package fyi.sysmapper.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import fyi.sysmapper.backend.entity.MapWorkspaceEntity;
import fyi.sysmapper.backend.entity.SystemCatalogEntity;
import fyi.sysmapper.backend.entity.SystemConnectionEntity;
import fyi.sysmapper.backend.entity.SystemNodeEntity;
import fyi.sysmapper.backend.repository.CharacterSessionRepository;
import fyi.sysmapper.backend.repository.MapWorkspaceRepository;
import fyi.sysmapper.backend.repository.SystemConnectionRepository;
import fyi.sysmapper.backend.repository.SystemNodeRepository;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;

@Service
@RequiredArgsConstructor
@Slf4j
public class EsiPollingService {

    private static final String ESI_BASE = "https://esi.evetech.net/latest";
    private static final String SSO_TOKEN_URL = "https://login.eveonline.com/v2/oauth/token";
    private static final String USER_AGENT = "SysMapper/1.0 (https://app.sysmapper.fyi)";
    private static final Duration HTTP_TIMEOUT = Duration.ofSeconds(5);
    private static final long GLOBAL_POLL_TIMEOUT_SECONDS = 4L;
    private static final long HOUR_MS = 3_600_000L;
    private static final long OFFLINE_POLL_INTERVAL_MS = 15_000L;
    private static final long ACTIVE_FRONTEND_OFFLINE_POLL_MS = 5_000L;
    private static final long FRONTEND_ACTIVE_WINDOW_MS = 20_000L;
    private static final int ESI_ERROR_LIMIT_THRESHOLD = 20;
    private static final long ESI_PAUSE_SECONDS = 30L;

    private final CharacterSessionRepository sessionRepo;
    private final SystemNodeRepository nodeRepo;
    private final SystemConnectionRepository connectionRepo;
    private final SystemCatalogService catalogService;
    private final MapWorkspaceRepository mapRepo;
    private final MapPermissionService permissionService;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;

    @Value("${app.eve.client-id:}")
    private String eveClientId;

    private final ExecutorService virtualExecutor = Executors.newVirtualThreadPerTaskExecutor();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(HTTP_TIMEOUT)
            .executor(virtualExecutor)
            .build();

    private final Map<Long, Instant> lastPollByCharacter = new ConcurrentHashMap<>();
    private final Set<String> clearedMaps = ConcurrentHashMap.newKeySet();
    private final AtomicReference<Instant> lastFrontendActivity = new AtomicReference<>(Instant.EPOCH);
    private final AtomicReference<Instant> esiPausedUntil = new AtomicReference<>(Instant.EPOCH);
    private final Object dbLock = new Object();

    @PreDestroy
    public void shutdown() {
        virtualExecutor.close();
    }

    public void recordFrontendActivity() {
        lastFrontendActivity.set(Instant.now());
    }

    public void markMapCleared(String mapId) {
        clearedMaps.add(resolveMapId(mapId));
    }

    public void unmarkMapCleared(String mapId) {
        clearedMaps.remove(resolveMapId(mapId));
    }

    public boolean isMapCleared(String mapId) {
        return clearedMaps.contains(resolveMapId(mapId));
    }

    public void syncNow() {
        recordFrontendActivity();
        lastPollByCharacter.clear();
        pollActiveCharacters();
    }

    @Scheduled(fixedDelayString = "${app.polling.interval-ms:5000}")
    public void pollActiveCharacters() {
        Instant now = Instant.now();
        Instant pausedUntil = esiPausedUntil.get();
        if (now.isBefore(pausedUntil)) {
            return;
        }

        List<PollInput> inputs = snapshotEligibleInputs(now);
        if (inputs.isEmpty()) {
            return;
        }

        List<CompletableFuture<PollOutcome>> futures = inputs.stream()
                .map(input -> CompletableFuture.supplyAsync(() -> fetchCharacterState(input), virtualExecutor))
                .toList();

        try {
            CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new))
                    .orTimeout(GLOBAL_POLL_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                    .join();
        } catch (Exception ex) {
            Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
            if (cause instanceof TimeoutException) {
                log.warn("Parallel ESI polling batch hit {}s global timeout ({} pilots)",
                        GLOBAL_POLL_TIMEOUT_SECONDS, inputs.size());
            }
        }

        List<PollOutcome> completed = new ArrayList<>(futures.size());
        for (CompletableFuture<PollOutcome> future : futures) {
            if (future.isDone() && !future.isCompletedExceptionally()) {
                completed.add(future.join());
            }
        }

        if (!completed.isEmpty()) {
            applyOutcomes(completed);
        }
    }

    private List<PollInput> snapshotEligibleInputs(Instant now) {
        boolean frontendActive = Duration.between(lastFrontendActivity.get(), now).toMillis() < FRONTEND_ACTIVE_WINDOW_MS;
        long offlineBackoffMs = frontendActive ? ACTIVE_FRONTEND_OFFLINE_POLL_MS : OFFLINE_POLL_INTERVAL_MS;

        List<CharacterSessionEntity> activeSessions = sessionRepo.findByActiveTrue();
        List<PollInput> inputs = new ArrayList<>(activeSessions.size());
        for (CharacterSessionEntity session : activeSessions) {
            Long characterId = session.getCharacterId();
            if (characterId == null) continue;
            boolean wasOffline = !session.isOnline();
            if (wasOffline) {
                Instant lastPoll = lastPollByCharacter.get(characterId);
                if (lastPoll != null && Duration.between(lastPoll, now).toMillis() < offlineBackoffMs) {
                    continue;
                }
            }
            lastPollByCharacter.put(characterId, now);
            inputs.add(new PollInput(
                    characterId,
                    session.getAccessToken(),
                    session.getRefreshToken(),
                    session.getExpiresAt(),
                    session.getCorporationId(),
                    session.getAllianceId(),
                    session.getCurrentSystemId(),
                    wasOffline,
                    resolveMapId(session.getActiveMapId())
            ));
        }
        return inputs;
    }

    private PollOutcome fetchCharacterState(PollInput input) {
        if (Instant.now().isBefore(esiPausedUntil.get())) {
            return PollOutcome.skipped(input.characterId());
        }

        try {
            Long corpId = input.corporationId();
            Long allianceId = input.allianceId();
            if (corpId == null) {
                JsonNode charInfo = getPublicEsiJson("/characters/" + input.characterId() + "/");
                if (charInfo != null) {
                    if (charInfo.has("corporation_id")) {
                        corpId = charInfo.get("corporation_id").asLong();
                    }
                    allianceId = charInfo.has("alliance_id") ? charInfo.get("alliance_id").asLong() : null;
                }
            }

            TokenState token = ensureValidToken(input.characterId(), input.accessToken(), input.refreshToken(), input.expiresAt());

            EsiResult onlineResult = getAuthedEsiWithRetry(
                    input.characterId(), "/characters/" + input.characterId() + "/online/", token);
            token = onlineResult.token();

            boolean isOnline = onlineResult.body() != null && onlineResult.body().path("online").asBoolean(false);
            if (!isOnline) {
                return new PollOutcome(
                        input.characterId(), true, false,
                        token.accessToken(), token.refreshToken(), token.expiresAt(),
                        corpId, allianceId, false, null, input.wasOffline(), input.mapId(), null
                );
            }

            if (input.wasOffline()) {
                lastPollByCharacter.remove(input.characterId());
            }

            EsiResult locResult = getAuthedEsiWithRetry(
                    input.characterId(), "/characters/" + input.characterId() + "/location/", token);
            token = locResult.token();

            Long newSystemId = locResult.body() != null && locResult.body().has("solar_system_id")
                    ? locResult.body().get("solar_system_id").asLong()
                    : null;

            return new PollOutcome(
                    input.characterId(), true, false,
                    token.accessToken(), token.refreshToken(), token.expiresAt(),
                    corpId, allianceId, true, newSystemId, input.wasOffline(), input.mapId(), null
            );
        } catch (Exception ex) {
            return new PollOutcome(
                    input.characterId(), false, false,
                    null, null, null,
                    null, null, false, null, input.wasOffline(), input.mapId(), ex.getMessage()
            );
        }
    }

    private void applyOutcomes(List<PollOutcome> outcomes) {
        synchronized (dbLock) {
            transactionTemplate.executeWithoutResult(status -> {
                for (PollOutcome outcome : outcomes) {
                    if (outcome.skipped()) continue;
                    if (!outcome.success()) {
                        log.warn("ESI polling failed for character {}: {}", outcome.characterId(), outcome.errorMessage());
                        continue;
                    }

                    CharacterSessionEntity session = sessionRepo.findById(outcome.characterId()).orElse(null);
                    if (session == null || !session.isActive()) continue;

                    session.setAccessToken(outcome.accessToken());
                    session.setRefreshToken(outcome.refreshToken());
                    session.setExpiresAt(outcome.expiresAt());
                    if (outcome.corporationId() != null) {
                        session.setCorporationId(outcome.corporationId());
                        session.setAllianceId(outcome.allianceId());
                    }
                    session.setOnline(outcome.online());

                    if (outcome.online() && outcome.newSystemId() != null) {
                        long newSystemId = outcome.newSystemId();
                        String connectedMapId = session.getConnectedMapId();
                        boolean canTrack = connectedMapId != null && !connectedMapId.isBlank()
                                && permissionService.canMapOnMap(connectedMapId, session.getCharacterId(), session.getSessionOwnerId());
                        boolean systemChanged = session.getCurrentSystemId() == null || session.getCurrentSystemId() != newSystemId;

                        if (systemChanged) {
                            Long prevSystemId = session.getCurrentSystemId();
                            session.setPreviousSystemId(prevSystemId);
                            session.setCurrentSystemId(newSystemId);
                            if (canTrack) {
                                clearedMaps.remove(connectedMapId);
                                handleSystemTransition(prevSystemId, newSystemId, connectedMapId);
                            }
                        } else if (canTrack && !clearedMaps.contains(connectedMapId)
                                && nodeRepo.findByMapIdScoped(connectedMapId).isEmpty()) {
                            handleSystemTransition(null, newSystemId, connectedMapId);
                        }
                    }

                    sessionRepo.save(session);
                }
            });
        }
    }

    public void seedEmptyMapFromAuthorizedPilots(String mapId) {
        if (mapId == null || mapId.isBlank() || clearedMaps.contains(mapId)) {
            return;
        }
        synchronized (dbLock) {
            transactionTemplate.executeWithoutResult(status -> {
                if (clearedMaps.contains(mapId) || !nodeRepo.findByMapIdScoped(mapId).isEmpty()) {
                    return;
                }

                List<CharacterSessionEntity> connected = sessionRepo.findByConnectedMapIdAndActiveTrue(mapId);
                CharacterSessionEntity onlinePilot = connected.stream()
                        .filter(s -> s.isOnline() && s.getCurrentSystemId() != null
                                && permissionService.canMapOnMap(mapId, s.getCharacterId(), s.getSessionOwnerId()))
                        .findFirst()
                        .orElse(null);

                if (onlinePilot != null && onlinePilot.getCurrentSystemId() != null) {
                    createNodeFromCatalogOrEsi(onlinePilot.getCurrentSystemId(), null, mapId);
                }
            });
        }
    }

    public void populateCharacterAffiliation(CharacterSessionEntity session) {
        if (session.getCharacterId() == null) return;
        try {
            JsonNode charInfo = getPublicEsiJson("/characters/" + session.getCharacterId() + "/");
            if (charInfo != null) {
                if (charInfo.has("corporation_id")) {
                    session.setCorporationId(charInfo.get("corporation_id").asLong());
                }
                if (charInfo.has("alliance_id")) {
                    session.setAllianceId(charInfo.get("alliance_id").asLong());
                } else {
                    session.setAllianceId(null);
                }
            }
        } catch (Exception ex) {
            log.warn("Failed to fetch ESI character affiliation for {}: {}", session.getCharacterId(), ex.getMessage());
        }
    }

    private TokenState ensureValidToken(long characterId, String accessToken, String refreshToken, Long expiresAt)
            throws Exception {
        long now = System.currentTimeMillis();
        boolean hasToken = accessToken != null && !accessToken.isBlank();
        boolean notExpiringSoon = expiresAt != null && now < expiresAt - 60_000L;
        if (hasToken && notExpiringSoon) {
            return new TokenState(accessToken, refreshToken, expiresAt);
        }
        return refreshAccessToken(characterId, refreshToken);
    }

    private TokenState refreshAccessToken(long characterId, String refreshToken) throws Exception {
        if (eveClientId == null || eveClientId.isBlank()) {
            log.error("Cannot refresh EVE OAuth2 token for character {}: app.eve.client-id is blank", characterId);
            throw new IllegalStateException("EVE client-id not configured");
        }
        if (refreshToken == null || refreshToken.isBlank()) {
            log.warn("Cannot refresh EVE OAuth2 token for character {}: refreshToken is missing", characterId);
            throw new IllegalStateException("Refresh token missing");
        }

        String formBody = "grant_type=refresh_token"
                + "&refresh_token=" + URLEncoder.encode(refreshToken, StandardCharsets.UTF_8)
                + "&client_id=" + URLEncoder.encode(eveClientId, StandardCharsets.UTF_8);

        HttpRequest req = HttpRequest.newBuilder(URI.create(SSO_TOKEN_URL))
                .timeout(HTTP_TIMEOUT)
                .header("User-Agent", USER_AGENT)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(formBody))
                .build();

        HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            log.error("EVE SSO token refresh failed for character {} (HTTP {}): {}",
                    characterId, res.statusCode(), res.body());
            throw new IllegalStateException("EVE SSO refresh HTTP " + res.statusCode());
        }

        JsonNode tokenRes = objectMapper.readTree(res.body());
        if (tokenRes == null || !tokenRes.has("access_token")) {
            log.error("EVE SSO token refresh returned empty/invalid payload for character {}: {}", characterId, res.body());
            throw new IllegalStateException("Invalid EVE SSO refresh response");
        }

        long now = System.currentTimeMillis();
        String newAccess = tokenRes.get("access_token").asText();
        String newRefresh = tokenRes.has("refresh_token") && !tokenRes.get("refresh_token").asText("").isBlank()
                ? tokenRes.get("refresh_token").asText()
                : refreshToken;
        long expiresIn = tokenRes.path("expires_in").asLong(1199);
        long newExpiresAt = now + expiresIn * 1000L;
        log.info("Refreshed EVE OAuth2 token for character {} (expires in {}s)", characterId, expiresIn);
        return new TokenState(newAccess, newRefresh, newExpiresAt);
    }

    private EsiResult getAuthedEsiWithRetry(long characterId, String path, TokenState token) throws Exception {
        HttpResponse<String> res = sendEsiGet(path, token.accessToken());
        if (res.statusCode() == 401) {
            log.info("ESI returned 401 Unauthorized for character {} on {}, refreshing OAuth2 token...", characterId, path);
            TokenState refreshed = refreshAccessToken(characterId, token.refreshToken());
            res = sendEsiGet(path, refreshed.accessToken());
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw new IllegalStateException("ESI " + path + " HTTP " + res.statusCode());
            }
            return new EsiResult(objectMapper.readTree(res.body()), refreshed);
        }
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IllegalStateException("ESI " + path + " HTTP " + res.statusCode());
        }
        return new EsiResult(objectMapper.readTree(res.body()), token);
    }

    private JsonNode getPublicEsiJson(String path) throws Exception {
        HttpResponse<String> res = sendEsiGet(path, null);
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IllegalStateException("ESI " + path + " HTTP " + res.statusCode());
        }
        return objectMapper.readTree(res.body());
    }

    private HttpResponse<String> sendEsiGet(String path, String bearerToken) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(ESI_BASE + path))
                .timeout(HTTP_TIMEOUT)
                .header("User-Agent", USER_AGENT)
                .GET();
        if (bearerToken != null && !bearerToken.isBlank()) {
            builder.header("Authorization", "Bearer " + bearerToken);
        }
        HttpResponse<String> res = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        checkEsiErrorLimit(res);
        return res;
    }

    private void checkEsiErrorLimit(HttpResponse<?> res) {
        if (res.statusCode() == 420) {
            esiPausedUntil.set(Instant.now().plusSeconds(ESI_PAUSE_SECONDS));
            log.warn("ESI returned HTTP 420 Error Limited; pausing ESI polling for {}s", ESI_PAUSE_SECONDS);
            return;
        }
        res.headers().firstValue("X-ESI-Error-Limit-Remain").ifPresent(raw -> {
            try {
                int remain = Integer.parseInt(raw.trim());
                if (remain < ESI_ERROR_LIMIT_THRESHOLD) {
                    esiPausedUntil.set(Instant.now().plusSeconds(ESI_PAUSE_SECONDS));
                    log.warn("ESI X-ESI-Error-Limit-Remain is {} (< {}); pausing ESI polling for {}s to prevent 420 ban",
                            remain, ESI_ERROR_LIMIT_THRESHOLD, ESI_PAUSE_SECONDS);
                }
            } catch (NumberFormatException ignored) {
            }
        });
    }

    private static String resolveMapId(String mapId) {
        return (mapId == null || mapId.isBlank()) ? "default" : mapId.trim();
    }

    private void handleSystemTransition(Long prevSystemId, long newSystemId, String mapId) {
        if (prevSystemId != null && prevSystemId != newSystemId) {
            boolean trackKSpaceGates = mapRepo.findById(mapId)
                    .map(MapWorkspaceEntity::isTrackKSpaceGates)
                    .orElse(false);
            if (!trackKSpaceGates && catalogService.hasStargateLink(prevSystemId, newSystemId)) {
                String prevClass = catalogService.findById(prevSystemId)
                        .map(SystemCatalogEntity::getSystemClass)
                        .orElse(null);
                String newClass = catalogService.findById(newSystemId)
                        .map(SystemCatalogEntity::getSystemClass)
                        .orElse(null);
                if (isKSpaceClass(prevClass) && isKSpaceClass(newClass)) {
                    return;
                }
            }
        }

        SystemNodeEntity prevNode = prevSystemId != null
                ? nodeRepo.findBySolarSystemIdAndMapIdScoped(prevSystemId, mapId).orElse(null)
                : null;
        SystemNodeEntity targetNode = nodeRepo.findBySolarSystemIdAndMapIdScoped(newSystemId, mapId)
                .orElseGet(() -> {
                    SystemNodeEntity resolvedPlaceholder = tryResolvePlaceholder(prevNode, newSystemId, mapId);
                    return resolvedPlaceholder != null
                            ? resolvedPlaceholder
                            : createNodeFromCatalogOrEsi(newSystemId, prevNode, mapId);
                });

        if (prevNode != null && !prevNode.getId().equals(targetNode.getId())) {
            String[] pair = {prevNode.getId(), targetNode.getId()};
            Arrays.sort(pair);
            String edgeId = pair[0] + "--" + pair[1];
            SystemConnectionEntity existingEdge = connectionRepo.findById(edgeId).orElse(null);
            if (existingEdge == null) {
                boolean isStargate = prevSystemId != null && catalogService.hasStargateLink(prevSystemId, newSystemId);
                if (isStargate) {
                    connectionRepo.save(SystemConnectionEntity.builder()
                            .id(edgeId)
                            .mapId(mapId)
                            .nodeA(pair[0])
                            .nodeB(pair[1])
                            .connectionType("stargate")
                            .build());
                } else {
                    long now = System.currentTimeMillis();
                    connectionRepo.save(SystemConnectionEntity.builder()
                            .id(edgeId)
                            .mapId(mapId)
                            .nodeA(pair[0])
                            .nodeB(pair[1])
                            .connectionType("wormhole")
                            .observedState("decay")
                            .minExpiresAt(now + 4 * HOUR_MS)
                            .maxExpiresAt(now + 24 * HOUR_MS)
                            .lastObsAt(now)
                            .sourceSignatureCode(targetNode.getSourceSignatureCode())
                            .build());
                }
            } else if (targetNode.getSourceSignatureCode() != null
                    && !targetNode.getSourceSignatureCode().isBlank()
                    && (existingEdge.getSourceSignatureCode() == null || existingEdge.getSourceSignatureCode().isBlank())) {
                existingEdge.setSourceSignatureCode(targetNode.getSourceSignatureCode());
                connectionRepo.save(existingEdge);
            }
        }
    }

    private SystemNodeEntity tryResolvePlaceholder(SystemNodeEntity prevNode, long newSystemId, String mapId) {
        if (prevNode == null) return null;
        String prevId = prevNode.getId();
        List<String> neighborIds = connectionRepo.findByMapIdScoped(mapId).stream()
                .filter(c -> prevId.equals(c.getNodeA()) || prevId.equals(c.getNodeB()))
                .map(c -> prevId.equals(c.getNodeA()) ? c.getNodeB() : c.getNodeA())
                .toList();
        if (neighborIds.isEmpty()) return null;

        List<SystemNodeEntity> placeholders = nodeRepo.findAllById(neighborIds).stream()
                .filter(n -> n.isPlaceholder() && mapId.equals(n.getMapId()))
                .toList();
        if (placeholders.isEmpty()) return null;

        SystemNodeEntity ph = placeholders.stream()
                .filter(SystemNodeEntity::isArmedForJump)
                .findFirst()
                .orElse(placeholders.size() == 1 ? placeholders.get(0) : null);
        if (ph == null) return null;

        ph.setSolarSystemId(newSystemId);
        ph.setPlaceholder(false);
        ph.setArmedForJump(false);
        ph.setPlaceholderLabel(null);
        SystemCatalogEntity catalog = catalogService.findById(newSystemId).orElse(null);
        if (catalog != null) {
            ph.setName(catalog.getName());
            ph.setSystemClass(catalog.getSystemClass());
            ph.setSecurityStatus(catalog.getSecurityStatus());
            ph.setEffect(catalog.getEffect());
            ph.setShattered(catalog.getShattered());
            ph.setStaticsJson(catalog.getStaticsJson());
            ph.setPlanetsJson(catalog.getPlanetsJson());
        } else {
            ph.setName("System " + newSystemId);
            ph.setSystemClass(newSystemId >= 31_000_000L && newSystemId < 32_000_000L ? "c3" : "ns");
        }
        SystemNodeEntity saved = nodeRepo.save(ph);

        if (saved.getSourceSignatureCode() != null && !saved.getSourceSignatureCode().isBlank()) {
            String[] pair = {prevId, saved.getId()};
            Arrays.sort(pair);
            String edgeId = pair[0] + "--" + pair[1];
            connectionRepo.findById(edgeId).ifPresent(edge -> {
                if (edge.getSourceSignatureCode() == null || edge.getSourceSignatureCode().isBlank()) {
                    edge.setSourceSignatureCode(saved.getSourceSignatureCode());
                    connectionRepo.save(edge);
                }
            });
        }

        return saved;
    }

    private SystemNodeEntity createNodeFromCatalogOrEsi(long solarSystemId, SystemNodeEntity prevNode, String mapId) {
        double x = prevNode != null ? prevNode.getX() + 340 : 120;
        double y = prevNode != null ? prevNode.getY() + 42 : 100;
        String nodeId = "default".equals(mapId) ? "sys-" + solarSystemId : mapId + ":sys-" + solarSystemId;

        SystemCatalogEntity catalog = catalogService.findById(solarSystemId).orElse(null);
        if (catalog != null) {
            return nodeRepo.save(SystemNodeEntity.builder()
                    .id(nodeId)
                    .mapId(mapId)
                    .solarSystemId(solarSystemId)
                    .x(x)
                    .y(y)
                    .systemClass(catalog.getSystemClass())
                    .securityStatus(catalog.getSecurityStatus())
                    .name(catalog.getName())
                    .effect(catalog.getEffect())
                    .shattered(catalog.getShattered())
                    .staticsJson(catalog.getStaticsJson())
                    .planetsJson(catalog.getPlanetsJson())
                    .currentLocation(true)
                    .build());
        }

        String name = "System " + solarSystemId;
        double sec = 0.0;
        try {
            JsonNode sysInfo = getPublicEsiJson("/universe/systems/" + solarSystemId + "/");
            if (sysInfo != null) {
                name = sysInfo.path("name").asText(name);
                sec = sysInfo.path("security_status").asDouble(0.0);
            }
        } catch (Exception ex) {
            log.warn("Failed to fetch ESI system info for {}: {}", solarSystemId, ex.getMessage());
        }
        String sysClass = inferClass(solarSystemId, name, sec);

        return nodeRepo.save(SystemNodeEntity.builder()
                .id(nodeId)
                .mapId(mapId)
                .solarSystemId(solarSystemId)
                .x(x)
                .y(y)
                .systemClass(sysClass)
                .securityStatus(sec)
                .name(name)
                .currentLocation(true)
                .build());
    }

    private static boolean isKSpaceClass(String sysClass) {
        return "hs".equalsIgnoreCase(sysClass)
                || "ls".equalsIgnoreCase(sysClass)
                || "ns".equalsIgnoreCase(sysClass);
    }

    private String inferClass(long id, String name, double sec) {
        if ("Thera".equalsIgnoreCase(name)) return "thera";
        if (id >= 31_000_000L && id < 32_000_000L) return "c3";
        if (sec >= 0.45) return "hs";
        if (sec > 0.0) return "ls";
        return "ns";
    }

    private record PollInput(
            long characterId,
            String accessToken,
            String refreshToken,
            Long expiresAt,
            Long corporationId,
            Long allianceId,
            Long currentSystemId,
            boolean wasOffline,
            String mapId
    ) {
    }

    private record PollOutcome(
            long characterId,
            boolean success,
            boolean skipped,
            String accessToken,
            String refreshToken,
            Long expiresAt,
            Long corporationId,
            Long allianceId,
            boolean online,
            Long newSystemId,
            boolean wasOffline,
            String mapId,
            String errorMessage
    ) {
        static PollOutcome skipped(long characterId) {
            return new PollOutcome(characterId, false, true, null, null, null, null, null, false, null, false, null, null);
        }
    }

    private record TokenState(String accessToken, String refreshToken, Long expiresAt) {
    }

    private record EsiResult(JsonNode body, TokenState token) {
    }
}
