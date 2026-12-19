package fyi.sysmapper.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import fyi.sysmapper.backend.entity.SystemCatalogEntity;
import fyi.sysmapper.backend.entity.SystemConnectionEntity;
import fyi.sysmapper.backend.entity.SystemNodeEntity;
import fyi.sysmapper.backend.repository.CharacterSessionRepository;
import fyi.sysmapper.backend.repository.SystemConnectionRepository;
import fyi.sysmapper.backend.repository.SystemNodeRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

@Service
@RequiredArgsConstructor
@Slf4j
public class EsiPollingService {

    private static final String ESI_BASE = "https://esi.evetech.net/latest";
    private static final String SSO_TOKEN_URL = "https://login.eveonline.com/v2/oauth/token";
    private static final long HOUR_MS = 3_600_000L;
    private static final long OFFLINE_POLL_INTERVAL_MS = 15_000L;
    private static final long ACTIVE_FRONTEND_OFFLINE_POLL_MS = 5_000L;
    private static final long FRONTEND_ACTIVE_WINDOW_MS = 20_000L;

    private final CharacterSessionRepository sessionRepo;
    private final SystemNodeRepository nodeRepo;
    private final SystemConnectionRepository connectionRepo;
    private final SystemCatalogService catalogService;

    @Value("${app.eve.client-id:}")
    private String eveClientId;

    private final RestClient restClient = RestClient.create();
    private final Map<Long, Instant> lastPollByCharacter = new ConcurrentHashMap<>();
    private final AtomicReference<Instant> lastFrontendActivity = new AtomicReference<>(Instant.EPOCH);

    public void recordFrontendActivity() {
        lastFrontendActivity.set(Instant.now());
    }

    @Transactional
    public void syncNow() {
        recordFrontendActivity();
        lastPollByCharacter.clear();
        pollActiveCharacters();
    }

    @Scheduled(fixedDelayString = "${app.polling.interval-ms:5000}")
    @Transactional
    public void pollActiveCharacters() {
        List<CharacterSessionEntity> sessions = sessionRepo.findByActiveTrue();
        for (CharacterSessionEntity session : sessions) {
            try {
                pollCharacter(session);
            } catch (Exception ex) {
                log.warn("ESI polling failed for character {}: {}", session.getCharacterId(), ex.getMessage());
            }
        }
    }

    private void pollCharacter(CharacterSessionEntity session) {
        Long characterId = session.getCharacterId();
        Instant now = Instant.now();
        boolean wasOffline = !session.isOnline();
        if (wasOffline) {
            Instant lastPoll = lastPollByCharacter.get(characterId);
            boolean frontendActive = Duration.between(lastFrontendActivity.get(), now).toMillis() < FRONTEND_ACTIVE_WINDOW_MS;
            long backoffMs = frontendActive ? ACTIVE_FRONTEND_OFFLINE_POLL_MS : OFFLINE_POLL_INTERVAL_MS;
            if (lastPoll != null && Duration.between(lastPoll, now).toMillis() < backoffMs) {
                return;
            }
        }
        lastPollByCharacter.put(characterId, now);

        if (session.getCorporationId() == null) {
            populateCharacterAffiliation(session);
        }
        ensureValidToken(session);

        JsonNode onlineNode = getEsiWithAuthRetry(session, "/characters/{id}/online/");

        boolean isOnline = onlineNode != null && onlineNode.path("online").asBoolean(false);
        session.setOnline(isOnline);

        if (!isOnline) {
            sessionRepo.save(session);
            return;
        }

        if (wasOffline) {
            lastPollByCharacter.remove(characterId);
        }

        JsonNode locNode = getEsiWithAuthRetry(session, "/characters/{id}/location/");

        if (locNode == null || !locNode.has("solar_system_id")) {
            sessionRepo.save(session);
            return;
        }

        long newSystemId = locNode.get("solar_system_id").asLong();
        if (session.getCurrentSystemId() == null || session.getCurrentSystemId() != newSystemId) {
            Long prevSystemId = session.getCurrentSystemId();
            session.setPreviousSystemId(prevSystemId);
            session.setCurrentSystemId(newSystemId);
            String mapId = resolveMapId(session.getActiveMapId());
            handleSystemTransition(prevSystemId, newSystemId, mapId);
        }
        sessionRepo.save(session);
    }

    public void populateCharacterAffiliation(CharacterSessionEntity session) {
        if (session.getCharacterId() == null) return;
        try {
            JsonNode charInfo = restClient.get()
                    .uri(ESI_BASE + "/characters/{id}/", session.getCharacterId())
                    .retrieve()
                    .body(JsonNode.class);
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

    private static String resolveMapId(String mapId) {
        return (mapId == null || mapId.isBlank()) ? "default" : mapId.trim();
    }

    private JsonNode getEsiWithAuthRetry(CharacterSessionEntity session, String path) {
        try {
            return restClient.get()
                    .uri(ESI_BASE + path, session.getCharacterId())
                    .header("Authorization", "Bearer " + session.getAccessToken())
                    .retrieve()
                    .body(JsonNode.class);
        } catch (HttpClientErrorException.Unauthorized ex) {
            log.info("ESI returned 401 Unauthorized for character {} on {}, refreshing OAuth2 token...",
                    session.getCharacterId(), path);
            refreshAccessToken(session);
            return restClient.get()
                    .uri(ESI_BASE + path, session.getCharacterId())
                    .header("Authorization", "Bearer " + session.getAccessToken())
                    .retrieve()
                    .body(JsonNode.class);
        }
    }

    private void ensureValidToken(CharacterSessionEntity session) {
        long now = System.currentTimeMillis();
        boolean hasToken = session.getAccessToken() != null && !session.getAccessToken().isBlank();
        boolean notExpiringSoon = session.getExpiresAt() != null && now < session.getExpiresAt() - 60_000L;
        if (hasToken && notExpiringSoon) {
            return;
        }
        refreshAccessToken(session);
    }

    private void refreshAccessToken(CharacterSessionEntity session) {
        if (eveClientId == null || eveClientId.isBlank()) {
            log.error("Cannot refresh EVE OAuth2 token for character {}: app.eve.client-id (VITE_EVE_CLIENT_ID / EVE_CLIENT_ID) is blank",
                    session.getCharacterId());
            throw new IllegalStateException("EVE client-id not configured");
        }
        if (session.getRefreshToken() == null || session.getRefreshToken().isBlank()) {
            log.warn("Cannot refresh EVE OAuth2 token for character {}: refreshToken is missing",
                    session.getCharacterId());
            throw new IllegalStateException("Refresh token missing");
        }

        var form = new LinkedMultiValueMap<String, String>();
        form.add("grant_type", "refresh_token");
        form.add("refresh_token", session.getRefreshToken());
        form.add("client_id", eveClientId);

        JsonNode tokenRes;
        try {
            tokenRes = restClient.post()
                    .uri(SSO_TOKEN_URL)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientResponseException ex) {
            log.error("EVE SSO token refresh failed for character {} (HTTP {}): {}",
                    session.getCharacterId(), ex.getStatusCode(), ex.getResponseBodyAsString());
            throw ex;
        }

        if (tokenRes == null || !tokenRes.has("access_token")) {
            log.error("EVE SSO token refresh returned empty/invalid payload for character {}: {}",
                    session.getCharacterId(), tokenRes);
            throw new IllegalStateException("Invalid EVE SSO refresh response");
        }

        long now = System.currentTimeMillis();
        session.setAccessToken(tokenRes.get("access_token").asText());
        if (tokenRes.has("refresh_token") && !tokenRes.get("refresh_token").asText("").isBlank()) {
            session.setRefreshToken(tokenRes.get("refresh_token").asText());
        }
        long expiresIn = tokenRes.path("expires_in").asLong(1199);
        session.setExpiresAt(now + expiresIn * 1000L);
        sessionRepo.save(session);
        log.info("Refreshed EVE OAuth2 token for character {} (expires in {}s)", session.getCharacterId(), expiresIn);
    }

    private void handleSystemTransition(Long prevSystemId, long newSystemId, String mapId) {
        SystemNodeEntity prevNode = prevSystemId != null
                ? nodeRepo.findBySolarSystemIdAndMapIdScoped(prevSystemId, mapId).orElse(null)
                : null;
        SystemNodeEntity targetNode = nodeRepo.findBySolarSystemIdAndMapIdScoped(newSystemId, mapId)
                .orElseGet(() -> createNodeFromEsi(newSystemId, prevNode, mapId));

        for (SystemNodeEntity n : nodeRepo.findByMapIdScoped(mapId)) {
            n.setCurrentLocation(n.getId().equals(targetNode.getId()));
            nodeRepo.save(n);
        }

        if (prevNode != null && !prevNode.getId().equals(targetNode.getId())) {
            String[] pair = {prevNode.getId(), targetNode.getId()};
            Arrays.sort(pair);
            String edgeId = pair[0] + "--" + pair[1];
            if (!connectionRepo.existsById(edgeId)) {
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
                            .build());
                }
            }
        }
    }

    private SystemNodeEntity createNodeFromEsi(long solarSystemId, SystemNodeEntity prevNode, String mapId) {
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

        JsonNode sysInfo = restClient.get()
                .uri(ESI_BASE + "/universe/systems/{id}/", solarSystemId)
                .retrieve()
                .body(JsonNode.class);

        String name = sysInfo != null ? sysInfo.path("name").asText("System " + solarSystemId) : "System " + solarSystemId;
        double sec = sysInfo != null ? sysInfo.path("security_status").asDouble(0.0) : 0.0;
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

    private String inferClass(long id, String name, double sec) {
        if ("Thera".equalsIgnoreCase(name)) return "thera";
        if (id >= 31_000_000L && id < 32_000_000L) return "c3";
        if (sec >= 0.45) return "hs";
        if (sec > 0.0) return "ls";
        return "ns";
    }
}
