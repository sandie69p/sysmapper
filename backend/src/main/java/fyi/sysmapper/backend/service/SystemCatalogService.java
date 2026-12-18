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

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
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
import java.util.function.Consumer;
import java.util.stream.Stream;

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
            if (catalogRepo.count() > 0) {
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
        JsonNode sdeIndex = fetchJson(SDE_INDEX_URL);
        JsonNode anoikData = fetchJson(ANOIK_STATIC_URL);

        Map<Long, String> regions = new HashMap<>();
        String regionsUrl = sdeIndex.path("tables").path("mapRegions").path("jsonl").path("url").asText();
        streamJsonl(regionsUrl, row -> {
            long id = row.has("regionID") ? row.get("regionID").asLong() : row.path("_key").asLong(-1);
            if (id > 0) {
                regions.put(id, row.path("name").path("en").asText("Unknown"));
            }
        });

        Map<Long, Map<String, Integer>> planetsBySystem = new HashMap<>();
        String planetsUrl = sdeIndex.path("tables").path("mapPlanets").path("jsonl").path("url").asText();
        streamJsonl(planetsUrl, row -> {
            int typeId = row.path("typeID").asInt(-1);
            String planetType = PLANET_TYPE_MAP.get(typeId);
            if (planetType == null) return;
            long sysId = row.path("solarSystemID").asLong(-1);
            if (sysId <= 0) return;
            planetsBySystem
                    .computeIfAbsent(sysId, k -> new LinkedHashMap<>())
                    .merge(planetType, 1, Integer::sum);
        });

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
        }

        List<SystemCatalogEntity> systemBatch = new ArrayList<>(1000);
        String systemsUrl = sdeIndex.path("tables").path("mapSolarSystems").path("jsonl").path("url").asText();
        streamJsonl(systemsUrl, row -> {
            long id = row.has("solarSystemID") ? row.get("solarSystemID").asLong() : row.path("_key").asLong(-1);
            String name = row.path("name").path("en").asText("");
            if (id <= 0 || name.isBlank()) return;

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

        Map<String, StargateJumpEntity> gateBatch = new LinkedHashMap<>();
        String stargatesUrl = sdeIndex.path("tables").path("mapStargates").path("jsonl").path("url").asText();
        streamJsonl(stargatesUrl, row -> {
            long fromId = row.path("solarSystemID").asLong(-1);
            long toId = row.path("destination").path("solarSystemID").asLong(-1);
            if (fromId <= 0 || toId <= 0 || fromId == toId) return;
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

        log.info("Imported {} systems and {} stargate links into PostgreSQL", byId.size(), stargateEdges.size());
    }

    private JsonNode fetchJson(String url) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(30))
                .GET()
                .build();
        HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IllegalStateException("HTTP " + res.statusCode() + " from " + url);
        }
        return objectMapper.readTree(res.body());
    }

    private void streamJsonl(String url, Consumer<JsonNode> onRecord) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(120))
                .GET()
                .build();
        HttpResponse<Stream<String>> res = httpClient.send(req, HttpResponse.BodyHandlers.ofLines());
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IllegalStateException("HTTP " + res.statusCode() + " from " + url);
        }
        try (Stream<String> lines = res.body()) {
            lines.forEach(line -> {
                if (line == null || line.isBlank()) return;
                try {
                    onRecord.accept(objectMapper.readTree(line));
                } catch (Exception ignored) {
                }
            });
        }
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
        } catch (Exception ignored) {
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
