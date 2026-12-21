package fyi.sysmapper.backend.service;

import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import fyi.sysmapper.backend.repository.CharacterSessionRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class MapAccessGuard {

    private final SessionOwnerService sessionOwnerService;
    private final MapPermissionService permissionService;
    private final CharacterSessionRepository sessionRepo;

    public record AccessContext(String ownerId, String mapId) {}

    public String resolveOwnerId(HttpServletRequest request, HttpServletResponse response) {
        return sessionOwnerService.getOrCreateSessionOwnerId(request, response);
    }

    public String resolveEffectiveMapId(String mapId, String ownerId) {
        if (mapId == null || mapId.isBlank() || "default".equals(mapId.trim())) {
            return sessionOwnerService.getPersonalDefaultMapId(ownerId);
        }
        return mapId.trim();
    }

    public String personalDefaultMapId(String ownerId) {
        return sessionOwnerService.getPersonalDefaultMapId(ownerId);
    }

    public AccessContext requireView(
            String mapId,
            Long characterId,
            HttpServletRequest request,
            HttpServletResponse response,
            String errorMessage) {
        String ownerId = resolveOwnerId(request, response);
        String resolvedMapId = resolveEffectiveMapId(mapId, ownerId);
        if (!permissionService.canViewMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, errorMessage);
        }
        return new AccessContext(ownerId, resolvedMapId);
    }

    public AccessContext requireMap(
            String mapId,
            Long characterId,
            HttpServletRequest request,
            HttpServletResponse response,
            String errorMessage) {
        String ownerId = resolveOwnerId(request, response);
        String resolvedMapId = resolveEffectiveMapId(mapId, ownerId);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, errorMessage);
        }
        return new AccessContext(ownerId, resolvedMapId);
    }

    public AccessContext requireClear(
            String mapId,
            Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = resolveOwnerId(request, response);
        String resolvedMapId = resolveEffectiveMapId(mapId, ownerId);
        if (!permissionService.canClearMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to clear this map");
        }
        return new AccessContext(ownerId, resolvedMapId);
    }

    public void requireManagePermissions(String mapId, Long requesterCharacterId) {
        if (!permissionService.canManagePermissions(mapId, requesterCharacterId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to manage permissions for this map");
        }
    }

    public CharacterSessionEntity requireOwnedCharacter(Long characterId, String ownerId) {
        CharacterSessionEntity session = sessionRepo.findById(characterId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Character session not found"));
        if (!ownerId.equals(session.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized for this character");
        }
        return session;
    }

    public CharacterSessionEntity requireOwnedCharacterOrForbidden(Long characterId, String ownerId) {
        CharacterSessionEntity session = sessionRepo.findById(characterId).orElse(null);
        if (session == null || !ownerId.equals(session.getSessionOwnerId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized for this character");
        }
        return session;
    }
}
