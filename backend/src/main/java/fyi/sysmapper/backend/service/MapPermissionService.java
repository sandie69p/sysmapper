package fyi.sysmapper.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import fyi.sysmapper.backend.entity.CustomGroupEntity;
import fyi.sysmapper.backend.entity.CustomGroupMemberEntity;
import fyi.sysmapper.backend.entity.CustomGroupMemberId;
import fyi.sysmapper.backend.entity.MapPermissionEntity;
import fyi.sysmapper.backend.entity.MapPermissionId;
import fyi.sysmapper.backend.entity.MapScopeType;
import fyi.sysmapper.backend.entity.MapWorkspaceEntity;
import fyi.sysmapper.backend.repository.CharacterSessionRepository;
import fyi.sysmapper.backend.repository.CustomGroupMemberRepository;
import fyi.sysmapper.backend.repository.CustomGroupRepository;
import fyi.sysmapper.backend.repository.MapCleanerRepository;
import fyi.sysmapper.backend.repository.MapPermissionRepository;
import fyi.sysmapper.backend.repository.MapWorkspaceRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
@RequiredArgsConstructor
@Slf4j
public class MapPermissionService {

    private static final String ESI_BASE = "https://esi.evetech.net/latest";
    private static final long CACHE_TTL_MS = 15 * 60_000L;

    private final MapWorkspaceRepository mapRepo;
    private final MapCleanerRepository cleanerRepo;
    private final MapPermissionRepository permRepo;
    private final CustomGroupRepository groupRepo;
    private final CustomGroupMemberRepository memberRepo;
    private final CharacterSessionRepository sessionRepo;

    private final RestClient restClient = RestClient.create();
    private final Map<Long, CachedLong> corpCeoCache = new ConcurrentHashMap<>();
    private final Map<Long, CachedLong> allianceExecutorCache = new ConcurrentHashMap<>();

    public ResolvedMapPermissions resolvePermissions(String mapId, Long characterId, String sessionOwnerId) {
        if (mapId == null || mapId.isBlank()) {
            return ResolvedMapPermissions.NONE;
        }
        String trimmed = mapId.trim();

        if (trimmed.startsWith("personal:")) {
            boolean isOwner = sessionOwnerId != null && trimmed.equals("personal:" + sessionOwnerId);
            return isOwner
                    ? new ResolvedMapPermissions(true, true, true, false, false)
                    : ResolvedMapPermissions.NONE;
        }

        if ("default".equals(trimmed)) {
            return ResolvedMapPermissions.NONE;
        }

        MapWorkspaceEntity map = mapRepo.findById(trimmed).orElse(null);
        if (map == null || characterId == null) {
            return ResolvedMapPermissions.NONE;
        }

        if (canManagePermissions(map, characterId)) {
            return new ResolvedMapPermissions(true, true, true, true, true);
        }

        MapScopeType scope = map.getScopeType();
        if (scope == MapScopeType.PERSONAL) {
            return ResolvedMapPermissions.NONE;
        }

        CharacterSessionEntity session = sessionRepo.findById(characterId).orElse(null);
        boolean legacyCleaner = cleanerRepo.existsByMapIdAndCharacterId(trimmed, characterId);
        MapPermissionEntity explicit = permRepo.findById(new MapPermissionId(trimmed, characterId)).orElse(null);

        if (scope == MapScopeType.CORP) {
            Long corpId = parseLong(map.getScopeId());
            if (session == null || corpId == null || !corpId.equals(session.getCorporationId())) {
                return ResolvedMapPermissions.NONE;
            }
            if (explicit != null) {
                return new ResolvedMapPermissions(
                        explicit.isCanView(),
                        explicit.isCanMap(),
                        explicit.isCanClear() || legacyCleaner,
                        false,
                        false
                );
            }
            boolean primary = isPrimaryForScope(map);
            return new ResolvedMapPermissions(true, primary, legacyCleaner, false, false);
        }

        if (scope == MapScopeType.ALLIANCE) {
            Long allianceId = parseLong(map.getScopeId());
            if (session == null || allianceId == null || !allianceId.equals(session.getAllianceId())) {
                return ResolvedMapPermissions.NONE;
            }
            if (explicit != null) {
                return new ResolvedMapPermissions(
                        explicit.isCanView(),
                        explicit.isCanMap(),
                        explicit.isCanClear() || legacyCleaner,
                        false,
                        false
                );
            }
            boolean primary = isPrimaryForScope(map);
            return new ResolvedMapPermissions(true, primary, legacyCleaner, false, false);
        }

        if (scope == MapScopeType.CUSTOM && map.getScopeId() != null) {
            boolean isMember = memberRepo.existsById(new CustomGroupMemberId(map.getScopeId(), characterId));
            if (!isMember) {
                return ResolvedMapPermissions.NONE;
            }
            if (explicit != null) {
                return new ResolvedMapPermissions(
                        explicit.isCanView(),
                        explicit.isCanMap(),
                        explicit.isCanClear() || legacyCleaner,
                        false,
                        false
                );
            }
            return new ResolvedMapPermissions(true, false, legacyCleaner, false, false);
        }

        return ResolvedMapPermissions.NONE;
    }

    private boolean isPrimaryForScope(MapWorkspaceEntity map) {
        if (Boolean.TRUE.equals(map.getPrimaryForScope())) return true;
        if (map.getScopeType() == null || map.getScopeId() == null) return false;
        List<MapWorkspaceEntity> siblingMaps = mapRepo.findByScopeTypeAndScopeId(map.getScopeType(), map.getScopeId());
        if (siblingMaps.isEmpty()) return false;
        if (siblingMaps.stream().anyMatch(m -> Boolean.TRUE.equals(m.getPrimaryForScope()))) {
            return false;
        }
        MapWorkspaceEntity oldest = siblingMaps.stream()
                .min(Comparator.comparing(m -> m.getCreatedAt() != null ? m.getCreatedAt() : Long.MAX_VALUE))
                .orElse(null);
        return oldest != null && oldest.getId().equals(map.getId());
    }

    public boolean canViewMap(String mapId, Long characterId, String sessionOwnerId) {
        return resolvePermissions(mapId, characterId, sessionOwnerId).canView();
    }

    public boolean canMapOnMap(String mapId, Long characterId, String sessionOwnerId) {
        return resolvePermissions(mapId, characterId, sessionOwnerId).canMap();
    }

    public boolean canClearMap(String mapId, Long characterId, String sessionOwnerId) {
        return resolvePermissions(mapId, characterId, sessionOwnerId).canClear();
    }

    public boolean canManagePermissions(String mapId, Long characterId) {
        if (mapId == null || mapId.isBlank() || mapId.startsWith("personal:") || "default".equals(mapId)) {
            return false;
        }
        MapWorkspaceEntity map = mapRepo.findById(mapId.trim()).orElse(null);
        if (map == null || characterId == null) {
            return false;
        }
        return canManagePermissions(map, characterId);
    }

    public boolean canDeleteMap(String mapId, Long characterId) {
        return canManagePermissions(mapId, characterId);
    }

    public boolean canCreateMapInScope(Long characterId, MapScopeType scopeType, String scopeId) {
        if (characterId == null || scopeType == null) {
            return false;
        }
        if (scopeType == MapScopeType.PERSONAL) {
            return true;
        }
        if (scopeId == null || scopeId.isBlank()) {
            return false;
        }
        if (scopeType == MapScopeType.CUSTOM) {
            CustomGroupEntity group = groupRepo.findById(scopeId.trim()).orElse(null);
            if (group != null && characterId.equals(group.getOwnerCharacterId())) {
                return true;
            }
            CustomGroupMemberEntity member = memberRepo.findById(new CustomGroupMemberId(scopeId.trim(), characterId))
                    .orElse(null);
            return member != null && ("OWNER".equalsIgnoreCase(member.getRole()) || "ADMIN".equalsIgnoreCase(member.getRole()));
        }
        if (scopeType == MapScopeType.CORP) {
            Long corpId = parseLong(scopeId);
            if (corpId == null) return false;
            Long ceoId = getCorporationCeoId(corpId);
            if (characterId.equals(ceoId)) return true;
            return hasManageOnPrimaryScopeMap(MapScopeType.CORP, scopeId.trim(), characterId);
        }
        if (scopeType == MapScopeType.ALLIANCE) {
            Long allianceId = parseLong(scopeId);
            if (allianceId == null) return false;
            Long executorCorpId = getAllianceExecutorCorpId(allianceId);
            Long ceoId = executorCorpId != null ? getCorporationCeoId(executorCorpId) : null;
            if (characterId.equals(ceoId)) return true;
            return hasManageOnPrimaryScopeMap(MapScopeType.ALLIANCE, scopeId.trim(), characterId);
        }
        return false;
    }

    private boolean hasManageOnPrimaryScopeMap(MapScopeType scopeType, String scopeId, Long characterId) {
        List<MapWorkspaceEntity> maps = mapRepo.findByScopeTypeAndScopeId(scopeType, scopeId);
        return maps.stream()
                .filter(this::isPrimaryForScope)
                .anyMatch(m -> canManagePermissions(m, characterId));
    }

    private boolean canManagePermissions(MapWorkspaceEntity map, Long characterId) {
        if (characterId.equals(map.getOwnerCharacterId())) {
            return true;
        }
        MapScopeType scope = map.getScopeType();
        if (scope == null) {
            return false;
        }
        if (scope == MapScopeType.CORP) {
            Long corpId = parseLong(map.getScopeId());
            Long ceoId = corpId != null ? getCorporationCeoId(corpId) : null;
            return characterId.equals(ceoId);
        }
        if (scope == MapScopeType.ALLIANCE) {
            Long allianceId = parseLong(map.getScopeId());
            Long executorCorpId = allianceId != null ? getAllianceExecutorCorpId(allianceId) : null;
            Long ceoId = executorCorpId != null ? getCorporationCeoId(executorCorpId) : null;
            return characterId.equals(ceoId);
        }
        if (scope == MapScopeType.CUSTOM && map.getScopeId() != null) {
            CustomGroupEntity group = groupRepo.findById(map.getScopeId()).orElse(null);
            if (group != null && characterId.equals(group.getOwnerCharacterId())) {
                return true;
            }
            CustomGroupMemberEntity member = memberRepo.findById(new CustomGroupMemberId(map.getScopeId(), characterId))
                    .orElse(null);
            return member != null && ("OWNER".equalsIgnoreCase(member.getRole()) || "ADMIN".equalsIgnoreCase(member.getRole()));
        }
        return false;
    }

    public Long getCorporationCeoId(long corporationId) {
        long now = System.currentTimeMillis();
        CachedLong cached = corpCeoCache.get(corporationId);
        if (cached != null && now < cached.expiresAt()) {
            return cached.value();
        }
        try {
            JsonNode corp = restClient.get()
                    .uri(ESI_BASE + "/corporations/{id}/", corporationId)
                    .retrieve()
                    .body(JsonNode.class);
            if (corp != null && corp.has("ceo_id")) {
                long ceoId = corp.get("ceo_id").asLong();
                corpCeoCache.put(corporationId, new CachedLong(ceoId, now + CACHE_TTL_MS));
                return ceoId;
            }
        } catch (Exception ex) {
            log.warn("Failed to fetch ESI corporation {} CEO: {}", corporationId, ex.getMessage());
        }
        return cached != null ? cached.value() : null;
    }

    public Long getAllianceExecutorCorpId(long allianceId) {
        long now = System.currentTimeMillis();
        CachedLong cached = allianceExecutorCache.get(allianceId);
        if (cached != null && now < cached.expiresAt()) {
            return cached.value();
        }
        try {
            JsonNode alliance = restClient.get()
                    .uri(ESI_BASE + "/alliances/{id}/", allianceId)
                    .retrieve()
                    .body(JsonNode.class);
            if (alliance != null && alliance.has("executor_corporation_id")) {
                long corpId = alliance.get("executor_corporation_id").asLong();
                allianceExecutorCache.put(allianceId, new CachedLong(corpId, now + CACHE_TTL_MS));
                return corpId;
            }
        } catch (Exception ex) {
            log.warn("Failed to fetch ESI alliance {} executor corp: {}", allianceId, ex.getMessage());
        }
        return cached != null ? cached.value() : null;
    }

    public CharacterIdentity resolveCharacterIdentity(Long characterId, String characterName) {
        if (characterId != null) {
            if (characterName != null && !characterName.isBlank()) {
                return new CharacterIdentity(characterId, characterName.trim());
            }
            CharacterSessionEntity session = sessionRepo.findById(characterId).orElse(null);
            if (session != null && session.getCharacterName() != null) {
                return new CharacterIdentity(characterId, session.getCharacterName());
            }
            try {
                JsonNode charNode = restClient.get()
                        .uri(ESI_BASE + "/characters/{id}/", characterId)
                        .retrieve()
                        .body(JsonNode.class);
                if (charNode != null && charNode.has("name")) {
                    return new CharacterIdentity(characterId, charNode.get("name").asText());
                }
            } catch (Exception ex) {
                log.warn("Failed to resolve character name for {}: {}", characterId, ex.getMessage());
            }
            return new CharacterIdentity(characterId, "Pilot " + characterId);
        }

        if (characterName != null && !characterName.isBlank()) {
            String cleanName = characterName.trim();
            try {
                JsonNode idsRes = restClient.post()
                        .uri(ESI_BASE + "/universe/ids/")
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(List.of(cleanName))
                        .retrieve()
                        .body(JsonNode.class);
                JsonNode chars = idsRes != null ? idsRes.path("characters") : null;
                if (chars != null && chars.isArray() && !chars.isEmpty()) {
                    JsonNode first = chars.get(0);
                    return new CharacterIdentity(first.get("id").asLong(), first.path("name").asText(cleanName));
                }
            } catch (Exception ex) {
                log.warn("Failed to resolve character '{}' via ESI universe/ids: {}", cleanName, ex.getMessage());
            }
        }
        return null;
    }

    private static Long parseLong(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return Long.parseLong(value.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private record CachedLong(long value, long expiresAt) {
    }

    public record CharacterIdentity(long characterId, String characterName) {
    }

    public record ResolvedMapPermissions(
            boolean canView,
            boolean canMap,
            boolean canClear,
            boolean canDelete,
            boolean canManagePermissions
    ) {
        public static final ResolvedMapPermissions NONE = new ResolvedMapPermissions(false, false, false, false, false);
    }
}
