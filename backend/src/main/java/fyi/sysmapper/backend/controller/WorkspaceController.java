package fyi.sysmapper.backend.controller;

import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import fyi.sysmapper.backend.entity.CustomGroupEntity;
import fyi.sysmapper.backend.entity.CustomGroupMemberEntity;
import fyi.sysmapper.backend.entity.CustomGroupMemberId;
import fyi.sysmapper.backend.entity.MapCleanerEntity;
import fyi.sysmapper.backend.entity.MapScopeType;
import fyi.sysmapper.backend.entity.MapWorkspaceEntity;
import fyi.sysmapper.backend.repository.CharacterSessionRepository;
import fyi.sysmapper.backend.repository.CustomGroupMemberRepository;
import fyi.sysmapper.backend.repository.CustomGroupRepository;
import fyi.sysmapper.backend.repository.MapCleanerRepository;
import fyi.sysmapper.backend.repository.MapWorkspaceRepository;
import fyi.sysmapper.backend.service.MapPermissionService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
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
    private final MapPermissionService permissionService;

    @GetMapping("/maps")
    public List<MapWorkspaceEntity> listAccessibleMaps(@RequestParam("characterId") Long characterId) {
        Map<String, MapWorkspaceEntity> result = new LinkedHashMap<>();

        mapRepo.findById("default").ifPresent(m -> result.put(m.getId(), m));

        for (MapWorkspaceEntity m : mapRepo.findByOwnerCharacterId(characterId)) {
            result.put(m.getId(), m);
        }
        for (MapWorkspaceEntity m : mapRepo.findByScopeTypeAndScopeId(MapScopeType.PERSONAL, String.valueOf(characterId))) {
            result.put(m.getId(), m);
        }

        CharacterSessionEntity session = sessionRepo.findById(characterId).orElse(null);
        if (session != null) {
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
        }

        List<String> groupIds = memberRepo.findByCharacterId(characterId).stream()
                .map(CustomGroupMemberEntity::getGroupId)
                .toList();
        if (!groupIds.isEmpty()) {
            for (MapWorkspaceEntity m : mapRepo.findByScopeTypeAndScopeIdIn(MapScopeType.CUSTOM, groupIds)) {
                result.put(m.getId(), m);
            }
        }

        return List.copyOf(result.values());
    }

    @PostMapping("/maps")
    public MapWorkspaceEntity createMap(@RequestBody Map<String, Object> payload) {
        String name = payload.get("name") != null ? String.valueOf(payload.get("name")).trim() : "";
        if (name.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Map name is required");
        }
        Long ownerCharacterId = payload.get("ownerCharacterId") instanceof Number n ? n.longValue() : null;
        if (ownerCharacterId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ownerCharacterId is required");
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

        MapWorkspaceEntity entity = MapWorkspaceEntity.builder()
                .id(UUID.randomUUID().toString())
                .name(name)
                .ownerCharacterId(ownerCharacterId)
                .scopeType(scopeType)
                .scopeId(scopeId)
                .createdAt(System.currentTimeMillis())
                .build();
        return mapRepo.save(entity);
    }

    @PostMapping("/groups")
    @Transactional
    public CustomGroupEntity createGroup(@RequestBody Map<String, Object> payload) {
        String name = payload.get("name") != null ? String.valueOf(payload.get("name")).trim() : "";
        if (name.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Group name is required");
        }
        Long ownerCharacterId = payload.get("ownerCharacterId") instanceof Number n ? n.longValue() : null;
        if (ownerCharacterId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ownerCharacterId is required");
        }

        String groupId = UUID.randomUUID().toString();
        CustomGroupEntity group = groupRepo.save(CustomGroupEntity.builder()
                .id(groupId)
                .name(name)
                .ownerCharacterId(ownerCharacterId)
                .inviteCode(generateInviteCode())
                .createdAt(System.currentTimeMillis())
                .build());

        memberRepo.save(CustomGroupMemberEntity.builder()
                .groupId(groupId)
                .characterId(ownerCharacterId)
                .role("OWNER")
                .build());

        return group;
    }

    @PostMapping("/groups/join")
    @Transactional
    public CustomGroupEntity joinGroup(@RequestBody Map<String, Object> payload) {
        String inviteCode = payload.get("inviteCode") != null
                ? String.valueOf(payload.get("inviteCode")).trim().toUpperCase(Locale.ROOT)
                : "";
        Long characterId = payload.get("characterId") instanceof Number n ? n.longValue() : null;
        if (inviteCode.isBlank() || characterId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "inviteCode and characterId are required");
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
        return group;
    }

    @GetMapping("/groups")
    public List<CustomGroupEntity> listGroups(@RequestParam("characterId") Long characterId) {
        List<String> groupIds = memberRepo.findByCharacterId(characterId).stream()
                .map(CustomGroupMemberEntity::getGroupId)
                .toList();
        if (groupIds.isEmpty()) return List.of();
        return groupRepo.findByIdIn(groupIds);
    }

    @GetMapping("/maps/{mapId}/permissions")
    public Map<String, Object> getMapPermissions(
            @PathVariable String mapId,
            @RequestParam(value = "characterId", required = false) Long characterId) {
        boolean canClear = permissionService.canClearMap(mapId, characterId);
        boolean canManage = permissionService.canManagePermissions(mapId, characterId);
        List<MapCleanerEntity> cleaners = cleanerRepo.findByMapId(mapId);
        return Map.of(
                "canClear", canClear,
                "canManagePermissions", canManage,
                "cleaners", cleaners
        );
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

    private static String generateInviteCode() {
        StringBuilder sb = new StringBuilder(8);
        for (int i = 0; i < 8; i++) {
            sb.append(INVITE_CHARS.charAt(RANDOM.nextInt(INVITE_CHARS.length())));
        }
        return sb.toString();
    }
}
