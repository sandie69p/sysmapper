package fyi.sysmapper.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import fyi.sysmapper.backend.entity.StargateJumpEntity;
import fyi.sysmapper.backend.entity.SystemCatalogEntity;
import fyi.sysmapper.backend.repository.StargateJumpRepository;
import fyi.sysmapper.backend.repository.SystemCatalogRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import java.util.zip.GZIPInputStream;

@Service
@RequiredArgsConstructor
@Slf4j
public class SystemCatalogService {

    private static final String SDE_INDEX_URL = "https://sde.evetech.net/tranquility/latest/";
    private static final String ANOIK_STATIC_URL = "https://anoik.is/static/static.json";

    private static final Map<Integer, String> PLANET_TYPE_MAP = Map.of(
            11, "Temperate",
            12, "Ice",
            13, "Gas",
            2014, "Oceanic",
            2015, "Lava",
            2016, "Barren",
            2017, "Storm",
            2063, "Plasma",
            30889, "Shattered"
    );

    private final SystemCatalogRepository catalogRepo;
    private final StargateJumpRepository stargateRepo;
    private final ObjectMapper objectMapper;

    private final Map<Long, SystemCatalogEntity> byId = new ConcurrentHashMap<>();
    private final Map<String, SystemCatalogEntity> byNameLower = new ConcurrentHashMap<>();
    private final Set<String> stargateEdges = ConcurrentHashMap.newKeySet();

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        Thread.ofVirtual().name("system-catalog-init").start(this::initializeCatalog);
    }

    private void initializeCatalog() {
        try {
            long existingCount = catalogRepo.count();
            if (existingCount > 0) {
                log.info("Found {} existing systems in PostgreSQL system_catalog, loading into cache...", existingCount);
                loadFromDatabase();
                return;
            }
            importFromSdeAndAnoik();
        } catch (Exception ex) {
            log.warn("Failed to initialize system catalog: {}", ex.getMessage(), ex);
        }
    }

    private void loadFromDatabase() {
        List<SystemCatalogEntity> systems = catalogRepo.findAll();
        for (SystemCatalogEntity sys : systems) {
            byId.put(sys.getSolarSystemId(), sys);
            byNameLower.put(sys.getNameLower(), sys);
        }
        List<StargateJumpEntity> jumps = stargateRepo.findAll();
        for (StargateJumpEntity jump : jumps) {
            stargateEdges.add(jump.getEdgeKey());
        }
        log.info("Loaded {} systems and {} stargate links from PostgreSQL", systems.size(), jumps.size());
    }

    private void importFromSdeAndAnoik() throws Exception {
        log.info("Importing EVE SDE and Anoik.is static catalog into PostgreSQL...");
        JsonNode sdeIndex = fetchJson(SDE_INDEX_URL, "SDE index");
        JsonNode anoikData = fetchJson(ANOIK_STATIC_URL, "Anoik.is static.json");

        Map<Long, String> regions = new HashMap<>();
        String regionsUrl = requireTableJsonlUrl(sdeIndex, "mapRegions");
        streamJsonl(regionsUrl, "SDE mapRegions", row -> {
            long id = row.has("regionID") ? row.get("regionID").asLong() : row.path("_key").asLong(-1);
            if (id > 0) {
                regions.put(id, row.path("name").path("en").asText("Unknown"));
            }
        });
        log.info("Parsed {} regions from SDE mapRegions", regions.size());

        Map<Long, Map<String, Integer>> planetsBySystem = new HashMap<>();
        String planetsUrl = requireTableJsonlUrl(sdeIndex, "mapPlanets");
        streamJsonl(planetsUrl, "SDE mapPlanets", row -> {
            int typeId = row.path("typeID").asInt(-1);
            String planetType = PLANET_TYPE_MAP.get(typeId);
            if (planetType == null) return;
            long sysId = row.path("solarSystemID").asLong(-1);
            if (sysId <= 0) return;
            planetsBySystem
                    .computeIfAbsent(sysId, k -> new LinkedHashMap<>())
                    .merge(planetType, 1, Integer::sum);
        });
        log.info("Parsed planet compositions for {} systems from SDE mapPlanets", planetsBySystem.size());

        Map<Long, AnoikEntry> anoikById = new HashMap<>();
        JsonNode whDefs = anoikData.path("wormholes");
        JsonNode anoikSystems = anoikData.path("systems");
        if (anoikSystems.isObject()) {
            anoikSystems.fields().forEachRemaining(entry -> {
                JsonNode sys = entry.getValue();
                long solarSystemId = sys.path("solarSystemID").asLong(-1);
                if (solarSystemId <= 0) return;
                String whClass = sys.path("wormholeClass").asText("c3");
                String effect = sys.path("effectName").asText("");
                if (effect.isBlank()) effect = "No Effect";

                List<Map<String, String>> statics = new ArrayList<>();
                for (JsonNode codeNode : sys.path("statics")) {
                    String code = codeNode.asText("");
                    String dest = whDefs.path(code).path("dest").asText(null);
                    if (dest != null && !dest.isBlank()) {
                        statics.add(Map.of("code", code, "dest", dest));
                    }
                }
                anoikById.put(solarSystemId, new AnoikEntry(whClass, effect, statics));
            });
        } else {
            log.warn("Anoik.is static.json missing 'systems' object");
        }
        log.info("Parsed {} wormhole systems from Anoik.is", anoikById.size());

        List<SystemCatalogEntity> systemBatch = new ArrayList<>(1000);
        AtomicInteger skippedSystems = new AtomicInteger();
        String systemsUrl = requireTableJsonlUrl(sdeIndex, "mapSolarSystems");
        streamJsonl(systemsUrl, "SDE mapSolarSystems", row -> {
            long id = row.has("solarSystemID") ? row.get("solarSystemID").asLong() : row.path("_key").asLong(-1);
            String name = row.path("name").path("en").asText("");
            if (id <= 0 || name.isBlank()) {
                skippedSystems.incrementAndGet();
                return;
            }

            double sec = row.path("securityStatus").asDouble(0.0);
            long regionId = row.path("regionID").asLong(-1);
            String regionName = regions.getOrDefault(regionId, "Unknown");
            Map<String, Integer> planets = planetsBySystem.getOrDefault(id, Map.of());
            String shattered = computeShatteredState(planets);
            AnoikEntry anoik = anoikById.get(id);

            String systemClass = anoik != null ? anoik.systemClass() : inferKSpaceClass(name, sec);
            String effect = anoik != null ? anoik.effect() : "No Effect";
            List<Map<String, String>> statics = anoik != null ? anoik.statics() : List.of();

            try {
                SystemCatalogEntity entity = SystemCatalogEntity.builder()
                        .solarSystemId(id)
                        .name(name)
                        .nameLower(name.toLowerCase(Locale.ROOT))
                        .securityStatus(sec)
                        .regionName(regionName)
                        .systemClass(systemClass)
                        .effect(effect)
                        .shattered(shattered)
                        .staticsJson(objectMapper.writeValueAsString(statics))
                        .planetsJson(objectMapper.writeValueAsString(planets))
                        .build();

                byId.put(id, entity);
                byNameLower.put(entity.getNameLower(), entity);
                systemBatch.add(entity);
                if (systemBatch.size() >= 1000) {
                    catalogRepo.saveAll(systemBatch);
                    systemBatch.clear();
                }
            } catch (Exception ex) {
                log.warn("Failed to serialize catalog system {}: {}", id, ex.getMessage());
            }
        });
        if (!systemBatch.isEmpty()) {
            catalogRepo.saveAll(systemBatch);
        }
        if (skippedSystems.get() > 0) {
            log.warn("Skipped {} rows in mapSolarSystems due to missing id/name", skippedSystems.get());
        }

        Map<String, StargateJumpEntity> gateBatch = new LinkedHashMap<>();
        AtomicInteger skippedGates = new AtomicInteger();
        String stargatesUrl = requireTableJsonlUrl(sdeIndex, "mapStargates");
        streamJsonl(stargatesUrl, "SDE mapStargates", row -> {
            long fromId = row.path("solarSystemID").asLong(-1);
            long toId = row.path("destination").path("solarSystemID").asLong(-1);
            if (fromId <= 0 || toId <= 0 || fromId == toId) {
                skippedGates.incrementAndGet();
                return;
            }
            long a = Math.min(fromId, toId);
            long b = Math.max(fromId, toId);
            String edgeKey = a + "--" + b;
            if (stargateEdges.add(edgeKey)) {
                gateBatch.put(edgeKey, new StargateJumpEntity(edgeKey, a, b));
                if (gateBatch.size() >= 1000) {
                    stargateRepo.saveAll(gateBatch.values());
                    gateBatch.clear();
                }
            }
        });
        if (!gateBatch.isEmpty()) {
            stargateRepo.saveAll(gateBatch.values());
        }
        if (skippedGates.get() > 0) {
            log.warn("Skipped {} rows in mapStargates due to missing solarSystemID/destination", skippedGates.get());
        }

        log.info("Imported {} systems and {} stargate links into PostgreSQL", byId.size(), stargateEdges.size());
    }

    private String requireTableJsonlUrl(JsonNode sdeIndex, String tableName) {
        String url = sdeIndex.path("tables").path(tableName).path("jsonl").path("url").asText("");
        if (url.isBlank()) {
            throw new IllegalStateException("Missing tables." + tableName + ".jsonl.url in SDE index");
        }
        return url;
    }

    private JsonNode fetchJson(String url, String label) throws Exception {
        log.info("Fetching {} from {}", label, url);
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(30))
                .header("Accept-Encoding", "gzip")
                .GET()
                .build();
        HttpResponse<InputStream> res = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
        String encoding = res.headers().firstValue("Content-Encoding").orElse("identity");
        log.info("Response for {}: HTTP {} (Content-Encoding: {})", label, res.statusCode(), encoding);

        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IllegalStateException("HTTP " + res.statusCode() + " from " + url);
        }

        try (InputStream decoded = openDecodedStream(res.body(), encoding)) {
            byte[] bytes = decoded.readAllBytes();
            log.info("Downloaded {} bytes for {}", bytes.length, label);
            return objectMapper.readTree(bytes);
        }
    }

    private void streamJsonl(String url, String label, Consumer<JsonNode> onRecord) throws Exception {
        log.info("Streaming {} from {}", label, url);
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(120))
                .header("Accept-Encoding", "gzip")
                .GET()
                .build();
        HttpResponse<InputStream> res = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
        String encoding = res.headers().firstValue("Content-Encoding").orElse("identity");
        log.info("Response for {}: HTTP {} (Content-Encoding: {})", label, res.statusCode(), encoding);

        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IllegalStateException("HTTP " + res.statusCode() + " from " + url);
        }

        int lineCount = 0;
        int parseErrors = 0;
        try (InputStream decoded = openDecodedStream(res.body(), encoding);
             BufferedReader reader = new BufferedReader(new InputStreamReader(decoded, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.isBlank()) continue;
                lineCount++;
                try {
                    onRecord.accept(objectMapper.readTree(line));
                } catch (Exception ex) {
                    parseErrors++;
                    if (parseErrors <= 3) {
                        log.warn("JSONL parse error in {} at line {}: {}", label, lineCount, ex.getMessage());
                    }
                }
            }
        }
        log.info("Finished streaming {}: {} lines read, {} parse errors", label, lineCount, parseErrors);
    }

    private InputStream openDecodedStream(InputStream raw, String contentEncoding) throws IOException {
        if (contentEncoding != null && contentEncoding.toLowerCase(Locale.ROOT).contains("gzip")) {
            return new GZIPInputStream(raw);
        }
        return raw;
    }

    public Optional<SystemCatalogEntity> findById(long solarSystemId) {
        SystemCatalogEntity cached = byId.get(solarSystemId);
        if (cached != null) return Optional.of(cached);
        Optional<SystemCatalogEntity> fromDb = catalogRepo.findById(solarSystemId);
        fromDb.ifPresent(sys -> {
            byId.put(sys.getSolarSystemId(), sys);
            byNameLower.put(sys.getNameLower(), sys);
        });
        return fromDb;
    }

    public Optional<SystemCatalogEntity> findByName(String name) {
        if (name == null || name.isBlank()) return Optional.empty();
        String lower = name.trim().toLowerCase(Locale.ROOT);
        SystemCatalogEntity cached = byNameLower.get(lower);
        if (cached != null) return Optional.of(cached);
        Optional<SystemCatalogEntity> fromDb = catalogRepo.findByNameLower(lower);
        fromDb.ifPresent(sys -> {
            byId.put(sys.getSolarSystemId(), sys);
            byNameLower.put(sys.getNameLower(), sys);
        });
        return fromDb;
    }

    public List<SystemCatalogEntity> searchByName(String query, int limit) {
        if (query == null) return List.of();
        String q = query.trim().toLowerCase(Locale.ROOT);
        if (q.length() < 2) return List.of();

        return byId.values().stream()
                .filter(s -> s.getNameLower().contains(q))
                .sorted(Comparator
                        .comparing((SystemCatalogEntity s) -> !s.getNameLower().startsWith(q))
                        .thenComparingInt(s -> s.getName().length())
                        .thenComparing(SystemCatalogEntity::getName))
                .limit(limit)
                .toList();
    }

    public boolean hasStargateLink(long sysA, long sysB) {
        if (sysA <= 0 || sysB <= 0 || sysA == sysB) return false;
        long a = Math.min(sysA, sysB);
        long b = Math.max(sysA, sysB);
        String key = a + "--" + b;
        if (stargateEdges.contains(key)) return true;
        if (stargateEdges.isEmpty() && stargateRepo.existsById(key)) {
            stargateEdges.add(key);
            return true;
        }
        return false;
    }

    public Map<String, Object> toDto(SystemCatalogEntity e) {
        var map = new LinkedHashMap<String, Object>();
        map.put("solarSystemId", e.getSolarSystemId());
        map.put("name", e.getName());
        if (e.getRegionName() != null) map.put("regionName", e.getRegionName());
        map.put("systemClass", e.getSystemClass());
        map.put("securityStatus", e.getSecurityStatus());
        if (e.getEffect() != null) map.put("effect", e.getEffect());
        if (e.getShattered() != null) map.put("shattered", e.getShattered());
        putJson(map, "statics", e.getStaticsJson());
        putJson(map, "planets", e.getPlanetsJson());
        return map;
    }

    private void putJson(Map<String, Object> target, String key, String rawJson) {
        if (rawJson == null || rawJson.isBlank()) return;
        try {
            target.put(key, objectMapper.readValue(rawJson, new TypeReference<>() {}));
        } catch (Exception ex) {
            log.warn("Failed to parse JSON field '{}' for catalog DTO: {}", key, ex.getMessage());
        }
    }

    private static String inferKSpaceClass(String name, double sec) {
        if ("Thera".equalsIgnoreCase(name)) return "thera";
        if (sec >= 0.45) return "hs";
        if (sec > 0.0) return "ls";
        return "ns";
    }

    private static String computeShatteredState(Map<String, Integer> planets) {
        if (planets.isEmpty()) return "none";
        int shatteredCount = planets.getOrDefault("Shattered", 0);
        if (shatteredCount == 0) return "none";
        int total = planets.values().stream().mapToInt(Integer::intValue).sum();
        return shatteredCount == total ? "full" : "partial";
    }

    private record AnoikEntry(String systemClass, String effect, List<Map<String, String>> statics) {
    }
}
