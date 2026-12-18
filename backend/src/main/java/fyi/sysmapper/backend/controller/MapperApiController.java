package fyi.sysmapper.backend.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import fyi.sysmapper.backend.entity.SystemConnectionEntity;
import fyi.sysmapper.backend.entity.SystemNodeEntity;
import fyi.sysmapper.backend.repository.CharacterSessionRepository;
import fyi.sysmapper.backend.repository.SystemConnectionRepository;
import fyi.sysmapper.backend.repository.SystemNodeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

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
    private final CharacterSessionRepository sessionRepo;
    private final ObjectMapper objectMapper;

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "ok");
    }

    @GetMapping("/map")
    public Map<String, Object> getMap() {
        List<Map<String, Object>> nodes = nodeRepo.findAll().stream().map(this::toNodeDto).toList();
        List<Map<String, Object>> connections = connectionRepo.findAll().stream().map(this::toEdgeDto).toList();
        return Map.of("nodes", nodes, "connections", connections);
    }

    @PostMapping("/map")
    @Transactional
    public Map<String, Object> saveMap(@RequestBody Map<String, List<Map<String, Object>>> payload) throws Exception {
        nodeRepo.deleteAll();
        connectionRepo.deleteAll();

        for (Map<String, Object> n : payload.getOrDefault("nodes", List.of())) {
            nodeRepo.save(SystemNodeEntity.builder()
                    .id(String.valueOf(n.get("id")))
                    .solarSystemId(n.get("solarSystemId") instanceof Number num ? num.longValue() : null)
                    .x(n.get("x") instanceof Number num ? num.doubleValue() : 0)
                    .y(n.get("y") instanceof Number num ? num.doubleValue() : 0)
                    .systemClass((String) n.getOrDefault("systemClass", "c3"))
                    .securityStatus(n.get("securityStatus") instanceof Number num ? num.doubleValue() : null)
                    .alias((String) n.get("alias"))
                    .name((String) n.getOrDefault("name", "Unknown"))
                    .effect((String) n.get("effect"))
                    .shattered((String) n.get("shattered"))
                    .status((String) n.get("status"))
                    .currentLocation(Boolean.TRUE.equals(n.get("isCurrentLocation")))
                    .home(Boolean.TRUE.equals(n.get("isHome")))
                    .hasStructure(Boolean.TRUE.equals(n.get("hasStructure")))
                    .danger(Boolean.TRUE.equals(n.get("isDanger")))
                    .badge((String) n.get("badge"))
                    .staticsJson(n.containsKey("statics") ? objectMapper.writeValueAsString(n.get("statics")) : null)
                    .wanderingJson(n.containsKey("wandering") ? objectMapper.writeValueAsString(n.get("wandering")) : null)
                    .planetsJson(n.containsKey("planets") ? objectMapper.writeValueAsString(n.get("planets")) : null)
                    .build());
        }

        for (Map<String, Object> c : payload.getOrDefault("connections", List.of())) {
            connectionRepo.save(SystemConnectionEntity.builder()
                    .id(String.valueOf(c.get("id")))
                    .nodeA(String.valueOf(c.get("a")))
                    .nodeB(String.valueOf(c.get("b")))
                    .connectionType((String) c.getOrDefault("connectionType", "wormhole"))
                    .whCode((String) c.get("whCode"))
                    .lifetime((String) c.get("lifetime"))
                    .mass((String) c.get("mass"))
                    .minExpiresAt(c.get("minExpiresAt") instanceof Number num ? num.longValue() : null)
                    .maxExpiresAt(c.get("maxExpiresAt") instanceof Number num ? num.longValue() : null)
                    .lastObsAt(c.get("lastObsAt") instanceof Number num ? num.longValue() : null)
                    .observedState((String) c.get("observedState"))
                    .build());
        }

        return Map.of("ok", true);
    }

    @GetMapping("/tracker/characters")
    public List<CharacterSessionEntity> listCharacters() {
        return sessionRepo.findByActiveTrue();
    }

    @PostMapping("/tracker/characters")
    public CharacterSessionEntity upsertCharacter(@RequestBody CharacterSessionEntity session) {
        session.setActive(true);
        return sessionRepo.save(session);
    }

    @DeleteMapping("/tracker/characters/{id}")
    public void deleteCharacter(@PathVariable Long id) {
        sessionRepo.deleteById(id);
    }

    private Map<String, Object> toNodeDto(SystemNodeEntity e) {
        var map = new LinkedHashMap<String, Object>();
        map.put("id", e.getId());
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
        map.put("isCurrentLocation", e.isCurrentLocation());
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
