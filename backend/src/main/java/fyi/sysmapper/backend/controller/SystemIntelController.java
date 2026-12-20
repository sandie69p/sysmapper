package fyi.sysmapper.backend.controller;

import fyi.sysmapper.backend.entity.SystemNodeEntity;
import fyi.sysmapper.backend.entity.SystemSignatureEntity;
import fyi.sysmapper.backend.entity.SystemStructureEntity;
import fyi.sysmapper.backend.repository.SystemSignatureRepository;
import fyi.sysmapper.backend.repository.SystemStructureRepository;
import fyi.sysmapper.backend.service.MapPermissionService;
import fyi.sysmapper.backend.service.SessionOwnerService;
import fyi.sysmapper.backend.service.SystemIntelService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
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

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/maps")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class SystemIntelController {

    private final SystemSignatureRepository sigRepo;
    private final SystemStructureRepository structRepo;
    private final SystemIntelService intelService;
    private final MapPermissionService permissionService;
    private final SessionOwnerService sessionOwnerService;

    private String resolveMapId(String mapId, HttpServletRequest request, HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        if (mapId == null || mapId.isBlank() || "default".equals(mapId.trim())) {
            return sessionOwnerService.getPersonalDefaultMapId(ownerId);
        }
        return mapId.trim();
    }

    @GetMapping("/{mapId}/systems/{systemId}/intel")
    public Map<String, Object> getIntel(
            @PathVariable String mapId,
            @PathVariable Long systemId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canViewMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to view intel on this map");
        }
        List<SystemSignatureEntity> signatures = sigRepo.findByMapIdAndSystemIdOrderBySigCodeAsc(resolvedMapId, systemId);
        List<SystemStructureEntity> structures = structRepo.findByMapIdAndSystemIdOrderByCategoryAscStructureNameAsc(resolvedMapId, systemId);
        return Map.of("signatures", signatures, "structures", structures);
    }

    @PostMapping("/{mapId}/systems/{systemId}/signatures/paste")
    public Map<String, Object> pasteSignatures(
            @PathVariable String mapId,
            @PathVariable Long systemId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            @RequestBody Map<String, Object> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to edit signatures on this map");
        }
        String rawText = payload.get("rawText") != null ? String.valueOf(payload.get("rawText")) : "";
        boolean pruneMissing = !payload.containsKey("pruneMissing") || Boolean.TRUE.equals(payload.get("pruneMissing"));
        List<SystemSignatureEntity> updated = intelService.pasteSignatures(resolvedMapId, systemId, rawText, pruneMissing);
        return Map.of("signatures", updated);
    }

    @DeleteMapping("/{mapId}/systems/{systemId}/signatures/{sigId}")
    public void deleteSignature(
            @PathVariable String mapId,
            @PathVariable Long systemId,
            @PathVariable String sigId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to delete signatures on this map");
        }
        sigRepo.findById(sigId).ifPresent(sig -> {
            if (resolvedMapId.equals(sig.getMapId()) && systemId.equals(sig.getSystemId())) {
                sigRepo.deleteById(sigId);
            }
        });
    }

    @PostMapping("/{mapId}/systems/{systemId}/placeholders")
    public SystemNodeEntity createPlaceholder(
            @PathVariable String mapId,
            @PathVariable Long systemId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            @RequestBody(required = false) Map<String, Object> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to create placeholders on this map");
        }
        String sigCode = payload != null && payload.get("sigCode") != null ? String.valueOf(payload.get("sigCode")) : null;
        try {
            return intelService.createPlaceholder(resolvedMapId, systemId, sigCode);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
    }

    @PostMapping("/{mapId}/placeholders/{nodeId}/resolve")
    public SystemNodeEntity resolvePlaceholder(
            @PathVariable String mapId,
            @PathVariable String nodeId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            @RequestBody Map<String, Object> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to resolve placeholders on this map");
        }
        Long targetSolarSystemId = payload.get("solarSystemId") instanceof Number n ? n.longValue() : null;
        if (targetSolarSystemId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "solarSystemId is required");
        }
        try {
            return intelService.resolvePlaceholder(resolvedMapId, nodeId, targetSolarSystemId);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
    }

    @PostMapping("/{mapId}/placeholders/{nodeId}/arm")
    public SystemNodeEntity armPlaceholder(
            @PathVariable String mapId,
            @PathVariable String nodeId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to arm placeholders on this map");
        }
        try {
            return intelService.armPlaceholder(resolvedMapId, nodeId);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
    }

    @PostMapping("/{mapId}/placeholders/{nodeId}/merge/{targetNodeId}")
    public SystemNodeEntity mergePlaceholder(
            @PathVariable String mapId,
            @PathVariable String nodeId,
            @PathVariable String targetNodeId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to merge placeholders on this map");
        }
        try {
            return intelService.mergePlaceholderIntoTarget(resolvedMapId, nodeId, targetNodeId);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }
    }

    @PostMapping("/{mapId}/systems/{systemId}/dscan/paste")
    public Map<String, Object> pasteDscan(
            @PathVariable String mapId,
            @PathVariable Long systemId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            @RequestBody Map<String, Object> payload,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to update structures on this map");
        }
        String rawText = payload.get("rawText") != null ? String.valueOf(payload.get("rawText")) : "";
        List<SystemStructureEntity> updated = intelService.pasteDscan(resolvedMapId, systemId, rawText);
        return Map.of("structures", updated);
    }

    @DeleteMapping("/{mapId}/systems/{systemId}/structures/{structureId}")
    public void deleteStructure(
            @PathVariable String mapId,
            @PathVariable Long systemId,
            @PathVariable String structureId,
            @RequestParam(value = "characterId", required = false) Long characterId,
            HttpServletRequest request,
            HttpServletResponse response) {
        String ownerId = sessionOwnerService.getOrCreateSessionOwnerId(request, response);
        String resolvedMapId = resolveMapId(mapId, request, response);
        if (!permissionService.canMapOnMap(resolvedMapId, characterId, ownerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not authorized to delete structures on this map");
        }
        structRepo.findById(structureId).ifPresent(st -> {
            if (resolvedMapId.equals(st.getMapId()) && systemId.equals(st.getSystemId())) {
                structRepo.deleteById(structureId);
            }
        });
    }
}
