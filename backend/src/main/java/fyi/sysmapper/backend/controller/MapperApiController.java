package fyi.sysmapper.backend.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import fyi.sysmapper.backend.entity.MapWorkspaceEntity;
import fyi.sysmapper.backend.entity.SystemConnectionEntity;
import fyi.sysmapper.backend.entity.SystemNodeEntity;
import fyi.sysmapper.backend.entity.SystemSignatureEntity;
import fyi.sysmapper.backend.entity.SystemStructureEntity;
import fyi.sysmapper.backend.repository.CharacterSessionRepository;
import fyi.sysmapper.backend.repository.MapWorkspaceRepository;
import fyi.sysmapper.backend.repository.SystemConnectionRepository;
import fyi.sysmapper.backend.repository.SystemNodeRepository;
import fyi.sysmapper.backend.repository.SystemSignatureRepository;
import fyi.sysmapper.backend.repository.SystemStructureRepository;
import fyi.sysmapper.backend.service.EsiPollingService;
import fyi.sysmapper.backend.service.MapPermissionService;
import fyi.sysmapper.backend.service.SessionOwnerService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class MapperApiController {

    private final SystemNodeRepository nodeRepo;
    private final SystemConnectionRepository connectionRepo;
    private final SystemSignatureRepository sigRepo;
    private final SystemStructureRepository structRepo;
    private final CharacterSessionRepository sessionRepo;
    private final MapWorkspaceRepository mapRepo;
    private final EsiPollingService esiPollingService;
    private final MapPermissionService permissionService;
    private final SessionOwnerService sessionOwnerService;
    private final ObjectMapper objectMapper;

    @Value("${sysmapper.beta.max-users:100}")
    private int maxBetaUsers;

    @Value("${sysmapper.beta.max-alts-per-session:6}")
    private int maxAltsPerSession;

    private String resolveEffectiveMapId(String mapId, String sessionOwnerId) {
        if (mapId == null || mapId.isBlank() || "default".equals(mapId.trim())) {
            return sessionOwnerService.getPersonalDefaultMapId(sessionOwnerId);
        }
        return mapId.trim();
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "ok");
    }

    @GetMapping("/beta/status")
    public Map<String, Object> betaStatus() {
        long activeUsers = sessionRepo.countDistinctActiveSessions();
        long spotsRemaining = Math.max(0L, maxBetaUsers - activeUsers);
        return Map.of(
                "activeUsers", activeUsers,
                "maxUsers", maxBetaUsers,
                "spotsRemaining", spotsRemaining
        );
    }

    @GetMapping("/map")
    public Map<String, Object> getMap(
            @RequestParam(value = "mapId", required = false) String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        esiPollingService.recordFrontendActivity();
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveEffectiveMapId(mapId, ownerId);

        if (!permissionService.canViewMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to view this map");
        }

        if (!esiPollingService.isMapCleared(resolvedMapId) && nodeRepo.findByMapIdScoped(resolvedMapId).isEmpty()) {
            esiPollingService.seedEmptyMapFromAuthorizedPilots(resolvedMapId);
        }

        List<CharacterSessionEntity> connectedSessions = sessionRepo.findByConnectedMapIdAndActiveTrue(resolvedMapId);
        Map<Long, Integer> pilotCountBySystem = new HashMap<>();
        List<Map<String, Object>> connectedPilots = connectedSessions.stream()
                .map(s -> {
                    if (s.isOnline() && s.getCurrentSystemId() != null) {
                        pilotCountBySystem.merge(s.getCurrentSystemId(), 1, Integer::sum);
                    }
                    Map<String, Object> p = new LinkedHashMap<>();
                    p.put("characterName", s.getCharacterName());
                    p.put("online", s.isOnline());
                    return p;
                })
                .toList();

        Map<Long, Integer> sigCountBySystem = new HashMap<>();
        Map<Long, Integer> unscannedWhBySystem = new HashMap<>();
        for (SystemSignatureEntity s : sigRepo.findByMapId(resolvedMapId)) {
            sigCountBySystem.merge(s.getSystemId(), 1, Integer::sum);
            if ("WORMHOLE".equalsIgnoreCase(s.getGroupType()) && (s.getLinkedNodeId() == null || s.getLinkedNodeId().isBlank())) {
                unscannedWhBySystem.merge(s.getSystemId(), 1, Integer::sum);
            }
        }
        Map<Long, Integer> structCountBySystem = new HashMap<>();
        for (SystemStructureEntity st : structRepo.findByMapId(resolvedMapId)) {
            structCountBySystem.merge(st.getSystemId(), 1, Integer::sum);
        }

        List<Map<String, Object>> nodes = nodeRepo.findByMapIdScoped(resolvedMapId).stream()
                .map(n -> {
                    Long sysId = n.getSolarSystemId();
                    return toNodeDto(
                            n,
                            sysId != null ? pilotCountBySystem.getOrDefault(sysId, 0) : 0,
                            sysId != null ? sigCountBySystem.getOrDefault(sysId, 0) : 0,
                            sysId != null ? unscannedWhBySystem.getOrDefault(sysId, 0) : 0,
                            sysId != null ? structCountBySystem.getOrDefault(sysId, 0) : 0
                    );
                })
                .toList();
        List<Map<String, Object>> connections = connectionRepo.findByMapIdScoped(resolvedMapId).stream()
                .map(this::toEdgeDto)
                .toList();

        boolean trackKSpaceGates = mapRepo.findById(resolvedMapId)
                .map(MapWorkspaceEntity::isTrackKSpaceGates)
                .orElse(false);

        return Map.of(
                "mapId", resolvedMapId,
                "trackKSpaceGates", trackKSpaceGates,
                "nodes", nodes,
                "connections", connections,
                "connectedPilots", connectedPilots
        );
    }

    @PostMapping("/map")
    @Transactional
    public Map<String, Object> saveMap(
            @RequestParam(value = "mapId", required = false) String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            @RequestBody Map<String, List<Map<String, Object>>> payload,
            HttpServletRequest request,
            HttpServletResponse response) throws Exception {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveEffectiveMapId(mapId, ownerId);

        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to edit this map");
        }

        List<Map<String, Object>> incomingNodes = payload.getOrDefault("nodes", List.of());
        if (!incomingNodes.isEmpty()) {
            esiPollingService.unmarkMapCleared(resolvedMapId);
        }
        for (Map<String, Object> n : incomingNodes) {
            String id = String.valueOf(n.get("id"));
            SystemNodeEntity entity = nodeRepo.findById(id).orElseGet(SystemNodeEntity::new);
            entity.setId(id);
            entity.setMapId(resolvedMapId);
            entity.setSolarSystemId(n.get("solarSystemId") instanceof Number num ? num.longValue() : entity.getSolarSystemId());
            entity.setX(n.get("x") instanceof Number num ? num.doubleValue() : entity.getX());
            entity.setY(n.get("y") instanceof Number num ? num.doubleValue() : entity.getY());
            entity.setSystemClass((String) n.getOrDefault("systemClass", entity.getSystemClass() != null ? entity.getSystemClass() : "c3"));
            entity.setSecurityStatus(n.get("securityStatus") instanceof Number num ? num.doubleValue() : entity.getSecurityStatus());
            entity.setAlias((String) n.get("alias"));
            entity.setName((String) n.getOrDefault("name", entity.getName() != null ? entity.getName() : "Unknown"));
            entity.setEffect((String) n.get("effect"));
            entity.setShattered((String) n.get("shattered"));
            entity.setStatus((String) n.get("status"));
            entity.setCurrentLocation(false);
            entity.setHome(Boolean.TRUE.equals(n.get("isHome")));
            entity.setHasStructure(Boolean.TRUE.equals(n.get("hasStructure")));
            entity.setDanger(Boolean.TRUE.equals(n.get("isDanger")));
            entity.setBadge((String) n.get("badge"));
            if (n.containsKey("statics")) {
                entity.setStaticsJson(objectMapper.writeValueAsString(n.get("statics")));
            }
            if (n.containsKey("wandering")) {
                entity.setWanderingJson(objectMapper.writeValueAsString(n.get("wandering")));
            }
            if (n.containsKey("planets")) {
                entity.setPlanetsJson(objectMapper.writeValueAsString(n.get("planets")));
            }
            if (n.containsKey("placeholder")) {
                entity.setPlaceholder(Boolean.TRUE.equals(n.get("placeholder")));
            }
            if (n.containsKey("armedForJump")) {
                entity.setArmedForJump(Boolean.TRUE.equals(n.get("armedForJump")));
            }
            if (n.containsKey("placeholderLabel")) {
                entity.setPlaceholderLabel((String) n.get("placeholderLabel"));
            }
            if (n.containsKey("sourceSignatureCode")) {
                entity.setSourceSignatureCode((String) n.get("sourceSignatureCode"));
            }
            nodeRepo.save(entity);
        }

        for (Map<String, Object> c : payload.getOrDefault("connections", List.of())) {
            String id = String.valueOf(c.get("id"));
            SystemConnectionEntity entity = connectionRepo.findById(id).orElseGet(SystemConnectionEntity::new);
            entity.setId(id);
            entity.setMapId(resolvedMapId);
            entity.setNodeA(String.valueOf(c.get("a")));
            entity.setNodeB(String.valueOf(c.get("b")));
            entity.setConnectionType((String) c.getOrDefault("connectionType", "wormhole"));
            entity.setWhCode((String) c.get("whCode"));
            entity.setLifetime((String) c.get("lifetime"));
            entity.setMass((String) c.get("mass"));
            entity.setMinExpiresAt(c.get("minExpiresAt") instanceof Number num ? num.longValue() : null);
            entity.setMaxExpiresAt(c.get("maxExpiresAt") instanceof Number num ? num.longValue() : null);
            entity.setLastObsAt(c.get("lastObsAt") instanceof Number num ? num.longValue() : null);
            entity.setObservedState((String) c.get("observedState"));
            connectionRepo.save(entity);
        }

        return Map.of("ok", true);
    }

    @DeleteMapping("/map/nodes/{id}")
    @Transactional
    public void deleteNode(
            @PathVariable String id,
            @RequestParam(value = "mapId", required = false) String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveEffectiveMapId(mapId, ownerId);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to edit this map");
        }
        nodeRepo.findById(id).ifPresent(node -> {
            if (resolvedMapId.equals(node.getMapId())) {
                nodeRepo.deleteById(id);
            }
        });
    }

    @DeleteMapping("/map/edges/{id}")
    @Transactional
    public void deleteEdge(
            @PathVariable String id,
            @RequestParam(value = "mapId", required = false) String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveEffectiveMapId(mapId, ownerId);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to edit this map");
        }
        connectionRepo.findById(id).ifPresent(edge -> {
            if (resolvedMapId.equals(edge.getMapId())) {
                connectionRepo.deleteById(id);
            }
        });
    }

    @DeleteMapping("/map")
    @Transactional
    public void clearMap(
            @RequestParam(value = "mapId", required = false) String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveEffectiveMapId(mapId, ownerId);
        if (!permissionService.canClearMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to clear this map");
        }
        esiPollingService.markMapCleared(resolvedMapId);
        sigRepo.deleteByMapId(resolvedMapId);
        structRepo.deleteByMapId(resolvedMapId);
        connectionRepo.deleteByMapIdScoped(resolvedMapId);
        nodeRepo.deleteByMapIdScoped(resolvedMapId);
    }

    @GetMapping("/tracker/characters")
    public List<CharacterSessionEntity> listCharacters(HttpServletRequest request, HttpServletResponse response) {
        esiPollingService.recordFrontendActivity();
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        return sessionRepo.findBySessionOwnerIdAndActiveTrue(ownerId);
    }

    @GetMapping("/characters")
    public List<CharacterSessionEntity> listCharactersAlias(HttpServletRequest request, HttpServletResponse response) {
        return listCharacters(request, response);
    }

    @PostMapping("/tracker/sync-now")
    public Map<String, Object> syncNow() {
        esiPollingService.syncNow();
        return Map.of("ok", true);
    }

    @PostMapping("/tracker/characters")
    public ResponseEntity<?> upsertCharacter(
            @RequestBody CharacterSessionEntity session,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        CharacterSessionEntity existing = sessionRepo.findById(session.getCharacterId()).orElse(null);

        if (existing == null) {
            long userAlts = sessionRepo.countBySessionOwnerIdAndActiveTrue(ownerId);
            if (userAlts == 0 && sessionRepo.countDistinctActiveSessions() >= maxBetaUsers) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                        "error", "Closed Beta capacity reached (" + maxBetaUsers + "/" + maxBetaUsers + " pilots)."
                ));
            }
            if (userAlts >= maxAltsPerSession) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                        "error", "Maximum alt limit per session reached (" + maxAltsPerSession + ")."
                ));
            }
        } else {
            if (session.getCorporationId() == null) session.setCorporationId(existing.getCorporationId());
            if (session.getAllianceId() == null) session.setAllianceId(existing.getAllianceId());
            if (ownerId.equals(existing.getSessionOwnerId())) {
                if (session.getActiveMapId() == null) session.setActiveMapId(existing.getActiveMapId());
                if (session.getConnectedMapId() == null) session.setConnectedMapId(existing.getConnectedMapId());
            }
        }

        if (session.getCorporationId() == null) {
            esiPollingService.populateCharacterAffiliation(session);
        }
        if (session.getActiveMapId() == null || session.getActiveMapId().isBlank() || "default".equals(session.getActiveMapId())) {
            session.setActiveMapId(sessionOwnerService.getPersonalDefaultMapId(ownerId));
        }
        session.setSessionOwnerId(ownerId);
        session.setActive(true);
        return ResponseEntity.ok(sessionRepo.save(session));
    }

    @DeleteMapping("/tracker/characters/{id}")
    public void deleteCharacter(
            @PathVariable Long id,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        CharacterSessionEntity existing = sessionRepo.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Character session not found"));
        if (!ownerId.equals(existing.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to remove this character");
        }
        sessionRepo.deleteById(id);
    }

    @PutMapping("/tracker/characters/{id}/active-map")
    public CharacterSessionEntity setActiveMap(
            @PathVariable Long id,
            @RequestBody Map<String, String> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        CharacterSessionEntity session = sessionRepo.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Character session not found"));
        if (!ownerId.equals(session.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized for this character");
        }
        String rawMapId = payload.getOrDefault("activeMapId", payload.get("mapId"));
        String resolvedMapId = resolveEffectiveMapId(rawMapId, ownerId);
        if (!permissionService.canViewMap(resolvedMapId, id, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to view this map");
        }
        session.setActiveMapId(resolvedMapId);
        return sessionRepo.save(session);
    }

    @PostMapping("/tracker/characters/{id}/connect")
    public CharacterSessionEntity connectToMap(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, String> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        CharacterSessionEntity session = sessionRepo.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Character session not found"));
        if (!ownerId.equals(session.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized for this character");
        }
        String rawMapId = payload != null ? payload.get("mapId") : null;
        String resolvedMapId = resolveEffectiveMapId(rawMapId, ownerId);
        if (!permissionService.canViewMap(resolvedMapId, id, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to access this map");
        }

        session.setConnectedMapId(resolvedMapId);
        session.setActiveMapId(resolvedMapId);
        CharacterSessionEntity saved = sessionRepo.save(session);

        if (saved.isOnline()
                && saved.getCurrentSystemId() != null
                && !esiPollingService.isMapCleared(resolvedMapId)
                && permissionService.canMapOnMap(resolvedMapId, id, ownerId)) {
            esiPollingService.seedEmptyMapFromAuthorizedPilots(resolvedMapId);
        }
        return saved;
    }

    @PostMapping("/tracker/characters/{id}/disconnect")
    public CharacterSessionEntity disconnectFromMap(
            @PathVariable Long id,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        CharacterSessionEntity session = sessionRepo.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Character session not found"));
        if (!ownerId.equals(session.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized for this character");
        }
        session.setConnectedMapId(null);
        return sessionRepo.save(session);
    }

    private Map<String, Object> toNodeDto(
            SystemNodeEntity e,
            int pilotCount,
            int signatureCount,
            int unscannedWhCount,
            int structureCount) {
        var map = new LinkedHashMap<String, Object>();
        map.put("id", e.getId());
        map.put("mapId", e.getMapId());
        if (e.getSolarSystemId() != null) map.put("solarSystemId", e.getSolarSystemId());
        map.put("x", e.getX());
        map.put("y", e.getY());
        map.put("systemClass", e.getSystemClass());
        if (e.getSecurityStatus() != null) map.put("securityStatus", e.getSecurityStatus());
        if (e.getAlias() != null) map.put("alias", e.getAlias());
        map.put("name", e.getName());
        if (e.getEffect() != null) map.put("effect", e.getEffect());
        if (e.getShattered() != null) map.put("shattered", e.getShattered());
        if (e.getStatus() != null) map.put("status", e.getStatus());
        map.put("pilotCount", pilotCount);
        map.put("signatureCount", signatureCount);
        map.put("unscannedWhCount", unscannedWhCount);
        map.put("structureCount", structureCount);
        if (e.isPlaceholder()) map.put("placeholder", true);
        if (e.isArmedForJump()) map.put("armedForJump", true);
        if (e.getPlaceholderLabel() != null) map.put("placeholderLabel", e.getPlaceholderLabel());
        if (e.getSourceSignatureCode() != null) map.put("sourceSignatureCode", e.getSourceSignatureCode());
        if (e.isHome()) map.put("isHome", true);
        if (e.isHasStructure()) map.put("hasStructure", true);
        if (e.isDanger()) map.put("isDanger", true);
        if (e.getBadge() != null) map.put("badge", e.getBadge());
        putJson(map, "statics", e.getStaticsJson());
        putJson(map, "wandering", e.getWanderingJson());
        putJson(map, "planets", e.getPlanetsJson());
        return map;
    }

    private Map<String, Object> toEdgeDto(SystemConnectionEntity e) {
        var map = new LinkedHashMap<String, Object>();
        map.put("id", e.getId());
        map.put("mapId", e.getMapId());
        map.put("a", e.getNodeA());
        map.put("b", e.getNodeB());
        map.put("connectionType", e.getConnectionType() != null ? e.getConnectionType() : "wormhole");
        if (e.getWhCode() != null) map.put("whCode", e.getWhCode());
        if (e.getLifetime() != null) map.put("lifetime", e.getLifetime());
        if (e.getMass() != null) map.put("mass", e.getMass());
        if (e.getMinExpiresAt() != null) map.put("minExpiresAt", e.getMinExpiresAt());
        if (e.getMaxExpiresAt() != null) map.put("maxExpiresAt", e.getMaxExpiresAt());
        if (e.getLastObsAt() != null) map.put("lastObsAt", e.getLastObsAt());
        if (e.getObservedState() != null) map.put("observedState", e.getObservedState());
        if (e.getSourceSignatureCode() != null) map.put("sourceSignatureCode", e.getSourceSignatureCode());
        return map;
    }

    private void putJson(Map<String, Object> target, String key, String rawJson) {
        if (rawJson == null || rawJson.isBlank()) return;
        try {
            target.put(key, objectMapper.readValue(rawJson, new TypeReference<>() {}));
        } catch (Exception ignored) {
        }
    }
}
