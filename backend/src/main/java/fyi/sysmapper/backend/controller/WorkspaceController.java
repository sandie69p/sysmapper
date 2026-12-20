package fyi.sysmapper.backend.controller;

import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import fyi.sysmapper.backend.entity.CustomGroupEntity;
import fyi.sysmapper.backend.entity.CustomGroupMemberEntity;
import fyi.sysmapper.backend.entity.CustomGroupMemberId;
import fyi.sysmapper.backend.entity.MapCleanerEntity;
import fyi.sysmapper.backend.entity.MapPermissionEntity;
import fyi.sysmapper.backend.entity.MapScopeType;
import fyi.sysmapper.backend.entity.MapWorkspaceEntity;
import fyi.sysmapper.backend.repository.CharacterSessionRepository;
import fyi.sysmapper.backend.repository.CustomGroupMemberRepository;
import fyi.sysmapper.backend.repository.CustomGroupRepository;
import fyi.sysmapper.backend.repository.MapCleanerRepository;
import fyi.sysmapper.backend.repository.MapPermissionRepository;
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
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class WorkspaceController {

    private static final String INVITE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final MapWorkspaceRepository mapRepo;
    private final CustomGroupRepository groupRepo;
    private final CustomGroupMemberRepository memberRepo;
    private final CharacterSessionRepository sessionRepo;
    private final MapCleanerRepository cleanerRepo;
    private final MapPermissionRepository permRepo;
    private final SystemNodeRepository nodeRepo;
    private final SystemConnectionRepository connectionRepo;
    private final SystemSignatureRepository sigRepo;
    private final SystemStructureRepository structRepo;
    private final MapPermissionService permissionService;
    private final EsiPollingService esiPollingService;
    private final SessionOwnerService sessionOwnerService;

    @GetMapping("/maps")
    public List<Map<String, Object>> listAccessibleMaps(
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String personalDefaultId = sessionOwnerService.getPersonalDefaultMapId(ownerId);

        List<Map<String, Object>> output = new ArrayList<>();
        boolean personalTrackGates = mapRepo.findById(personalDefaultId)
                .map(MapWorkspaceEntity::isTrackKSpaceGates)
                .orElse(false);
        var personalDefault = new LinkedHashMap<String, Object>();
        personalDefault.put("id", personalDefaultId);
        personalDefault.put("name", "Default (Personal)");
        personalDefault.put("ownerCharacterId", characterId);
        personalDefault.put("scopeType", "PERSONAL");
        personalDefault.put("scopeId", ownerId);
        personalDefault.put("trackKSpaceGates", personalTrackGates);
        personalDefault.put("canDelete", false);
        output.add(personalDefault);

        if (characterId == null) {
            return output;
        }

        CharacterSessionEntity session = sessionRepo.findById(characterId).orElse(null);
        if (session == null || !ownerId.equals(session.getSessionOwnerId())) {
            return output;
        }

        Map<String, MapWorkspaceEntity> result = new LinkedHashMap<>();
        for (MapWorkspaceEntity m : mapRepo.findByOwnerCharacterId(characterId)) {
            if (m.getScopeType() == MapScopeType.PERSONAL) {
                result.put(m.getId(), m);
            }
        }
        for (MapWorkspaceEntity m : mapRepo.findByScopeTypeAndScopeId(MapScopeType.PERSONAL, String.valueOf(characterId))) {
            result.put(m.getId(), m);
        }

        if (session.getCorporationId() != null) {
            for (MapWorkspaceEntity m : mapRepo.findByScopeTypeAndScopeId(
                    MapScopeType.CORP, String.valueOf(session.getCorporationId()))) {
                result.put(m.getId(), m);
            }
        }
        if (session.getAllianceId() != null) {
            for (MapWorkspaceEntity m : mapRepo.findByScopeTypeAndScopeId(
                    MapScopeType.ALLIANCE, String.valueOf(session.getAllianceId()))) {
                result.put(m.getId(), m);
            }
        }

        List<String> groupIds = memberRepo.findByCharacterId(characterId).stream()
                .map(CustomGroupMemberEntity::getGroupId)
                .toList();
        Map<String, String> groupNamesById = new LinkedHashMap<>();
        if (!groupIds.isEmpty()) {
            for (CustomGroupEntity g : groupRepo.findByIdIn(groupIds)) {
                groupNamesById.put(g.getId(), g.getName());
            }
            for (MapWorkspaceEntity m : mapRepo.findByScopeTypeAndScopeIdIn(MapScopeType.CUSTOM, groupIds)) {
                result.put(m.getId(), m);
            }
        }

        for (MapWorkspaceEntity m : result.values()) {
            if (permissionService.canViewMap(m.getId(), characterId, ownerId)) {
                output.add(toMapDto(m, characterId, groupNamesById));
            }
        }
        return output;
    }

    @PostMapping("/maps")
    public Map<String, Object> createMap(
            @RequestBody Map<String, Object> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String name = payload.get("name") != null ? String.valueOf(payload.get("name")).trim() : "";
        if (name.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Map name is required");
        }
        Long ownerCharacterId = payload.get("ownerCharacterId") instanceof Number n ? n.longValue() : null;
        if (ownerCharacterId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ownerCharacterId is required");
        }
        CharacterSessionEntity ownerSession = sessionRepo.findById(ownerCharacterId).orElse(null);
        if (ownerSession == null || !ownerId.equals(ownerSession.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized for this character");
        }

        MapScopeType scopeType = MapScopeType.PERSONAL;
        if (payload.get("scopeType") != null) {
            try {
                scopeType = MapScopeType.valueOf(String.valueOf(payload.get("scopeType")).trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException ex) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid scopeType");
            }
        }

        String scopeId = payload.get("scopeId") != null
                ? String.valueOf(payload.get("scopeId")).trim()
                : String.valueOf(ownerCharacterId);

        if (!permissionService.canCreateMapInScope(ownerCharacterId, scopeType, scopeId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to create maps in this scope");
        }

        boolean primaryForScope = (scopeType == MapScopeType.CORP || scopeType == MapScopeType.ALLIANCE)
                && mapRepo.findByScopeTypeAndScopeId(scopeType, scopeId).isEmpty();

        MapWorkspaceEntity saved = mapRepo.save(MapWorkspaceEntity.builder()
                .id(UUID.randomUUID().toString())
                .name(name)
                .ownerCharacterId(ownerCharacterId)
                .scopeType(scopeType)
                .scopeId(scopeId)
                .primaryForScope(primaryForScope)
                .trackKSpaceGates(false)
                .createdAt(System.currentTimeMillis())
                .build());

        Map<String, String> groupNames = new LinkedHashMap<>();
        if (scopeType == MapScopeType.CUSTOM) {
            groupRepo.findById(scopeId).ifPresent(g -> groupNames.put(g.getId(), g.getName()));
        }
        return toMapDto(saved, ownerCharacterId, groupNames);
    }

    @DeleteMapping("/maps/{mapId}")
    @Transactional
    public void deleteMap(
            @PathVariable String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        if ("default".equalsIgnoreCase(mapId) || mapId.startsWith("personal:")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cannot delete default personal map");
        }
        if (!permissionService.canDeleteMap(mapId, characterId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to delete this map");
        }

        String fallbackMapId = sessionOwnerService.getPersonalDefaultMapId(ownerId);
        for (CharacterSessionEntity s : sessionRepo.findByActiveMapId(mapId)) {
            s.setActiveMapId(s.getSessionOwnerId() != null
                    ? sessionOwnerService.getPersonalDefaultMapId(s.getSessionOwnerId())
                    : fallbackMapId);
            sessionRepo.save(s);
        }
        for (CharacterSessionEntity s : sessionRepo.findByConnectedMapId(mapId)) {
            s.setConnectedMapId(null);
            sessionRepo.save(s);
        }
        sigRepo.deleteByMapId(mapId);
        structRepo.deleteByMapId(mapId);
        connectionRepo.deleteByMapIdScoped(mapId);
        nodeRepo.deleteByMapIdScoped(mapId);
        cleanerRepo.deleteByMapId(mapId);
        permRepo.deleteByMapId(mapId);
        mapRepo.deleteById(mapId);
    }

    @PostMapping("/groups")
    @Transactional
    public CustomGroupEntity createGroup(
            @RequestBody Map<String, Object> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String name = payload.get("name") != null ? String.valueOf(payload.get("name")).trim() : "";
        if (name.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Group name is required");
        }
        Long ownerCharacterId = payload.get("ownerCharacterId") instanceof Number n ? n.longValue() : null;
        if (ownerCharacterId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ownerCharacterId is required");
        }
        CharacterSessionEntity ownerSession = sessionRepo.findById(ownerCharacterId).orElse(null);
        if (ownerSession == null || !ownerId.equals(ownerSession.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized for this character");
        }

        String groupId = UUID.randomUUID().toString();
        CustomGroupEntity group = groupRepo.saveAndFlush(CustomGroupEntity.builder()
                .id(groupId)
                .name(name)
                .ownerCharacterId(ownerCharacterId)
                .inviteCode(generateInviteCode())
                .createdAt(System.currentTimeMillis())
                .build());

        memberRepo.saveAndFlush(CustomGroupMemberEntity.builder()
                .groupId(groupId)
                .characterId(ownerCharacterId)
                .role("OWNER")
                .build());

        ensureGroupHasInitialMap(group);
        return group;
    }

    @PostMapping("/groups/join")
    @Transactional
    public CustomGroupEntity joinGroup(
            @RequestBody Map<String, Object> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String inviteCode = payload.get("inviteCode") != null
                ? String.valueOf(payload.get("inviteCode")).trim().toUpperCase(Locale.ROOT)
                : "";
        Long characterId = payload.get("characterId") instanceof Number n ? n.longValue() : null;
        if (inviteCode.isBlank() || characterId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "inviteCode and characterId are required");
        }
        CharacterSessionEntity session = sessionRepo.findById(characterId).orElse(null);
        if (session == null || !ownerId.equals(session.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized for this character");
        }

        CustomGroupEntity group = groupRepo.findByInviteCode(inviteCode)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Invalid invite code"));

        CustomGroupMemberId memberId = new CustomGroupMemberId(group.getId(), characterId);
        if (!memberRepo.existsById(memberId)) {
            memberRepo.save(CustomGroupMemberEntity.builder()
                    .groupId(group.getId())
                    .characterId(characterId)
                    .role("MEMBER")
                    .build());
        }
        ensureGroupHasInitialMap(group);
        return group;
    }

    @PatchMapping("/maps/{mapId}/settings")
    @Transactional
    public Map<String, Object> updateMapSettings(
            @PathVariable String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            @RequestBody Map<String, Object> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = "default".equals(mapId) ? sessionOwnerService.getPersonalDefaultMapId(ownerId) : mapId.trim();
        Long requesterId = characterId != null
                ? characterId
                : (payload.get("characterId") instanceof Number n ? n.longValue() : null);

        boolean allowed = permissionService.canManagePermissions(resolvedMapId, requesterId)
                || permissionService.canClearMap(resolvedMapId, requesterId, ownerId);
        if (!allowed) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to update settings for this map");
        }

        boolean trackKSpaceGates = Boolean.TRUE.equals(payload.get("trackKSpaceGates"));
        MapWorkspaceEntity entity = mapRepo.findById(resolvedMapId).orElseGet(() -> {
            if (!resolvedMapId.startsWith("personal:")) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Map not found");
            }
            return MapWorkspaceEntity.builder()
                    .id(resolvedMapId)
                    .name("Default (Personal)")
                    .ownerCharacterId(requesterId)
                    .scopeType(MapScopeType.PERSONAL)
                    .scopeId(ownerId)
                    .primaryForScope(true)
                    .createdAt(System.currentTimeMillis())
                    .build();
        });
        entity.setTrackKSpaceGates(trackKSpaceGates);
        mapRepo.save(entity);
        return Map.of("mapId", resolvedMapId, "trackKSpaceGates", entity.isTrackKSpaceGates());
    }

    @GetMapping("/maps/creation-scopes")
    public Map<String, Object> getCreationScopes(
            @RequestParam("characterId") Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        CharacterSessionEntity session = sessionRepo.findById(characterId).orElse(null);
        if (session == null || !ownerId.equals(session.getSessionOwnerId())) {
            return Map.of("personal", true, "corp", false, "alliance", false);
        }
        boolean canCorp = session.getCorporationId() != null
                && permissionService.canCreateMapInScope(characterId, MapScopeType.CORP, String.valueOf(session.getCorporationId()));
        boolean canAlliance = session.getAllianceId() != null
                && permissionService.canCreateMapInScope(characterId, MapScopeType.ALLIANCE, String.valueOf(session.getAllianceId()));
        return Map.of("personal", true, "corp", canCorp, "alliance", canAlliance);
    }

    @GetMapping("/groups")
    public List<Map<String, Object>> listGroups(
            @RequestParam("characterId") Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        CharacterSessionEntity session = sessionRepo.findById(characterId).orElse(null);
        if (session == null || !ownerId.equals(session.getSessionOwnerId())) {
            return List.of();
        }
        List<String> groupIds = memberRepo.findByCharacterId(characterId).stream()
                .map(CustomGroupMemberEntity::getGroupId)
                .toList();
        if (groupIds.isEmpty()) return List.of();
        return groupRepo.findByIdIn(groupIds).stream()
                .map(g -> {
                    var dto = new LinkedHashMap<String, Object>();
                    dto.put("id", g.getId());
                    dto.put("name", g.getName());
                    dto.put("ownerCharacterId", g.getOwnerCharacterId());
                    dto.put("inviteCode", g.getInviteCode());
                    dto.put("createdAt", g.getCreatedAt());
                    dto.put("canCreateMaps", permissionService.canCreateMapInScope(characterId, MapScopeType.CUSTOM, g.getId()));
                    return (Map<String, Object>) dto;
                })
                .toList();
    }

    @GetMapping("/maps/{mapId}/permissions")
    public Map<String, Object> getMapPermissions(
            @PathVariable String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = "default".equals(mapId) ? sessionOwnerService.getPersonalDefaultMapId(ownerId) : mapId;

        MapPermissionService.ResolvedMapPermissions perms =
                permissionService.resolvePermissions(resolvedMapId, characterId, ownerId);

        List<MapPermissionEntity> explicitPerms = perms.canManagePermissions()
                ? permRepo.findByMapId(resolvedMapId)
                : List.of();
        List<MapCleanerEntity> legacyCleaners = perms.canManagePermissions()
                ? cleanerRepo.findByMapId(resolvedMapId)
                : List.of();

        return Map.of(
                "canView", perms.canView(),
                "canMap", perms.canMap(),
                "canClear", perms.canClear(),
                "canDelete", perms.canDelete(),
                "canManagePermissions", perms.canManagePermissions(),
                "permissions", explicitPerms,
                "cleaners", legacyCleaners
        );
    }

    @PostMapping("/maps/{mapId}/permissions")
    @Transactional
    public MapPermissionEntity upsertMapPermission(
            @PathVariable String mapId,
            @RequestBody Map<String, Object> payload) {
        Long grantedBy = payload.get("grantedByCharacterId") instanceof Number n ? n.longValue() : null;
        if (!permissionService.canManagePermissions(mapId, grantedBy)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to manage permissions for this map");
        }

        Long targetId = payload.get("characterId") instanceof Number n ? n.longValue() : null;
        String targetName = payload.get("characterName") != null ? String.valueOf(payload.get("characterName")).trim() : null;
        MapPermissionService.CharacterIdentity identity = permissionService.resolveCharacterIdentity(targetId, targetName);
        if (identity == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Character not found");
        }

        boolean canView = !payload.containsKey("canView") || Boolean.TRUE.equals(payload.get("canView"));
        boolean canMap = Boolean.TRUE.equals(payload.get("canMap"));
        boolean canClear = Boolean.TRUE.equals(payload.get("canClear"));

        return permRepo.save(MapPermissionEntity.builder()
                .mapId(mapId)
                .characterId(identity.characterId())
                .characterName(identity.characterName())
                .canView(canView)
                .canMap(canMap)
                .canClear(canClear)
                .grantedByCharacterId(grantedBy)
                .build());
    }

    @DeleteMapping("/maps/{mapId}/permissions/{characterId}")
    @Transactional
    public void deleteMapPermission(
            @PathVariable String mapId,
            @PathVariable Long characterId,
            @RequestParam("requesterCharacterId") Long requesterCharacterId) {
        if (!permissionService.canManagePermissions(mapId, requesterCharacterId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to manage permissions for this map");
        }
        permRepo.deleteByMapIdAndCharacterId(mapId, characterId);
        cleanerRepo.deleteByMapIdAndCharacterId(mapId, characterId);
    }

    @PostMapping("/maps/{mapId}/cleaners")
    @Transactional
    public MapCleanerEntity addMapCleaner(
            @PathVariable String mapId,
            @RequestBody Map<String, Object> payload) {
        Long grantedBy = payload.get("grantedByCharacterId") instanceof Number n ? n.longValue() : null;
        if (!permissionService.canManagePermissions(mapId, grantedBy)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to manage permissions for this map");
        }

        Long targetId = payload.get("characterId") instanceof Number n ? n.longValue() : null;
        String targetName = payload.get("characterName") != null ? String.valueOf(payload.get("characterName")).trim() : null;
        MapPermissionService.CharacterIdentity identity = permissionService.resolveCharacterIdentity(targetId, targetName);
        if (identity == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Character not found");
        }

        return cleanerRepo.save(MapCleanerEntity.builder()
                .mapId(mapId)
                .characterId(identity.characterId())
                .characterName(identity.characterName())
                .grantedByCharacterId(grantedBy)
                .build());
    }

    @DeleteMapping("/maps/{mapId}/cleaners/{characterId}")
    @Transactional
    public void removeMapCleaner(
            @PathVariable String mapId,
            @PathVariable Long characterId,
            @RequestParam("requesterCharacterId") Long requesterCharacterId) {
        if (!permissionService.canManagePermissions(mapId, requesterCharacterId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to manage permissions for this map");
        }
        cleanerRepo.deleteByMapIdAndCharacterId(mapId, characterId);
    }

    private void ensureGroupHasInitialMap(CustomGroupEntity group) {
        if (group.getId() == null || group.getId().isBlank()) {
            return;
        }
        if (!mapRepo.findByScopeTypeAndScopeId(MapScopeType.CUSTOM, group.getId()).isEmpty()) {
            return;
        }
        mapRepo.saveAndFlush(MapWorkspaceEntity.builder()
                .id(UUID.randomUUID().toString())
                .name(group.getName())
                .ownerCharacterId(group.getOwnerCharacterId())
                .scopeType(MapScopeType.CUSTOM)
                .scopeId(group.getId())
                .primaryForScope(true)
                .createdAt(System.currentTimeMillis())
                .build());
    }

    private Map<String, Object> toMapDto(
            MapWorkspaceEntity m,
            Long characterId,
            Map<String, String> groupNamesById) {
        var dto = new LinkedHashMap<String, Object>();
        dto.put("id", m.getId());
        dto.put("name", m.getName());
        dto.put("ownerCharacterId", m.getOwnerCharacterId());
        dto.put("scopeType", m.getScopeType() != null ? m.getScopeType().name() : "PERSONAL");
        dto.put("scopeId", m.getScopeId());
        dto.put("createdAt", m.getCreatedAt());
        if (m.getScopeType() == MapScopeType.CUSTOM && m.getScopeId() != null) {
            String groupName = groupNamesById.get(m.getScopeId());
            if (groupName != null) dto.put("groupName", groupName);
        }
        dto.put("trackKSpaceGates", m.isTrackKSpaceGates());
        dto.put("canDelete", permissionService.canDeleteMap(m.getId(), characterId));
        return dto;
    }

    private static String generateInviteCode() {
        StringBuilder sb = new StringBuilder(8);
        for (int i = 0; i < 8; i++) {
            sb.append(INVITE_CHARS.charAt(RANDOM.nextInt(INVITE_CHARS.length())));
        }
        return sb.toString();
    }
}
