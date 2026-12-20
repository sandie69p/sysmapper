package fyi.sysmapper.backend.service;

import fyi.sysmapper.backend.entity.SystemCatalogEntity;
import fyi.sysmapper.backend.entity.SystemConnectionEntity;
import fyi.sysmapper.backend.entity.SystemNodeEntity;
import fyi.sysmapper.backend.entity.SystemSignatureEntity;
import fyi.sysmapper.backend.entity.SystemStructureEntity;
import fyi.sysmapper.backend.repository.SystemConnectionRepository;
import fyi.sysmapper.backend.repository.SystemNodeRepository;
import fyi.sysmapper.backend.repository.SystemSignatureRepository;
import fyi.sysmapper.backend.repository.SystemStructureRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class SystemIntelService {

    private static final Pattern SIG_CODE_PATTERN = Pattern.compile("^([A-Z]{3}-\\d{3})$");
    private static final Pattern TICKER_PATTERN = Pattern.compile("\\[([A-Za-z0-9._-]{2,6})\\]");
    private static final long HOUR_MS = 3_600_000L;

    private static final Map<String, String> STRUCTURE_CATEGORIES = Map.ofEntries(
            Map.entry("astrahus", "CITADEL"),
            Map.entry("fortizar", "CITADEL"),
            Map.entry("keepstar", "CITADEL"),
            Map.entry("raitaru", "ENGINEERING"),
            Map.entry("azbel", "ENGINEERING"),
            Map.entry("sotiyo", "ENGINEERING"),
            Map.entry("athanor", "REFINERY"),
            Map.entry("tatara", "REFINERY"),
            Map.entry("ansiblex jump gate", "OTHER"),
            Map.entry("pharolux cyno beacon", "OTHER"),
            Map.entry("tenebrex cyno jammer", "OTHER")
    );

    private final SystemSignatureRepository sigRepo;
    private final SystemStructureRepository structRepo;
    private final SystemNodeRepository nodeRepo;
    private final SystemConnectionRepository connectionRepo;
    private final SystemCatalogService catalogService;

    @Transactional
    public List<SystemSignatureEntity> pasteSignatures(String mapId, long systemId, String rawText, boolean pruneMissing) {
        if (rawText == null || rawText.isBlank()) {
            return sigRepo.findByMapIdAndSystemIdOrderBySigCodeAsc(mapId, systemId);
        }

        long now = System.currentTimeMillis();
        Set<String> seenCodes = new HashSet<>();

        for (String rawLine : rawText.split("\\r?\\n")) {
            String line = rawLine.trim();
            if (line.isBlank()) continue;
            String[] cols = rawLine.split("\t", -1);
            if (cols.length < 2) continue;

            String codeCandidate = cols[0].trim().toUpperCase(Locale.ROOT);
            Matcher m = SIG_CODE_PATTERN.matcher(codeCandidate);
            if (!m.matches()) continue;

            String sigCode = m.group(1);
            seenCodes.add(sigCode);

            String scanCategory = cols.length > 1 ? cols[1].trim() : "";
            String groupRaw = cols.length > 2 ? cols[2].trim() : "";
            String siteName = cols.length > 3 ? cols[3].trim() : "";
            String strength = cols.length > 4 ? cols[4].trim() : "";

            // Skip cosmic anomalies if someone pastes everything
            if (scanCategory.toLowerCase(Locale.ROOT).contains("anomaly")) {
                seenCodes.remove(sigCode);
                continue;
            }

            String groupType = classifySignatureGroup(groupRaw, siteName);

            SystemSignatureEntity entity = sigRepo
                    .findByMapIdAndSystemIdAndSigCode(mapId, systemId, sigCode)
                    .orElseGet(() -> SystemSignatureEntity.builder()
                            .id(UUID.randomUUID().toString())
                            .mapId(mapId)
                            .systemId(systemId)
                            .sigCode(sigCode)
                            .scannedAt(now)
                            .build());

            if (!groupType.equals("UNKNOWN") || entity.getGroupType() == null || entity.getGroupType().isBlank()) {
                entity.setGroupType(groupType);
            }
            if (!siteName.isBlank()) {
                entity.setSiteName(siteName);
            }
            if (!strength.isBlank()) {
                entity.setSignalStrength(strength);
            }
            entity.setUpdatedAt(now);
            sigRepo.save(entity);
        }

        if (pruneMissing && !seenCodes.isEmpty()) {
            List<SystemSignatureEntity> existing = sigRepo.findByMapIdAndSystemIdOrderBySigCodeAsc(mapId, systemId);
            for (SystemSignatureEntity s : existing) {
                if (!seenCodes.contains(s.getSigCode())) {
                    sigRepo.delete(s);
                }
            }
        }

        return sigRepo.findByMapIdAndSystemIdOrderBySigCodeAsc(mapId, systemId);
    }

    @Transactional
    public List<SystemStructureEntity> pasteDscan(String mapId, long systemId, String rawText) {
        if (rawText == null || rawText.isBlank()) {
            return structRepo.findByMapIdAndSystemIdOrderByCategoryAscStructureNameAsc(mapId, systemId);
        }

        long now = System.currentTimeMillis();
        for (String rawLine : rawText.split("\\r?\\n")) {
            String line = rawLine.trim();
            if (line.isBlank()) continue;
            String[] cols = rawLine.split("\t", -1);
            if (cols.length < 3) continue;

            String name = cols[1].trim();
            String typeName = cols[2].trim();
            if (typeName.isBlank()) continue;

            String category = classifyStructureCategory(typeName);
            if (category == null) continue;

            String structureName = name.isBlank() ? typeName : name;
            String ticker = extractTicker(structureName);

            SystemStructureEntity entity = structRepo
                    .findByMapIdAndSystemIdAndTypeNameAndStructureName(mapId, systemId, typeName, structureName)
                    .orElseGet(() -> SystemStructureEntity.builder()
                            .id(UUID.randomUUID().toString())
                            .mapId(mapId)
                            .systemId(systemId)
                            .typeName(typeName)
                            .structureName(structureName)
                            .category(category)
                            .build());

            entity.setCategory(category);
            if (ticker != null) {
                entity.setCorporationTicker(ticker);
            }
            entity.setLastSeenAt(now);
            structRepo.save(entity);
        }

        return structRepo.findByMapIdAndSystemIdOrderByCategoryAscStructureNameAsc(mapId, systemId);
    }

    @Transactional
    public SystemNodeEntity createPlaceholder(String mapId, long parentSystemId, String sigCode) {
        SystemNodeEntity parentNode = nodeRepo.findBySolarSystemIdAndMapIdScoped(parentSystemId, mapId)
                .orElseThrow(() -> new IllegalArgumentException("Parent system node not found on this map"));

        String cleanCode = sigCode != null && !sigCode.isBlank() ? sigCode.trim().toUpperCase(Locale.ROOT) : null;
        if (cleanCode != null) {
            SystemSignatureEntity existingSig = sigRepo
                    .findByMapIdAndSystemIdAndSigCode(mapId, parentSystemId, cleanCode)
                    .orElse(null);
            if (existingSig != null && existingSig.getLinkedNodeId() != null) {
                SystemNodeEntity linked = nodeRepo.findById(existingSig.getLinkedNodeId()).orElse(null);
                if (linked != null) {
                    if (linked.isPlaceholder()) {
                        disarmSiblingPlaceholders(mapId, parentNode.getId(), linked.getId());
                        linked.setArmedForJump(true);
                        return nodeRepo.save(linked);
                    }
                    return linked;
                }
            }
        }

        disarmSiblingPlaceholders(mapId, parentNode.getId(), null);

        String placeholderId = "ph-" + UUID.randomUUID();
        String label = cleanCode != null ? "Unscanned WH (" + cleanCode + ")" : "Unscanned WH";
        long existingCount = nodeRepo.findByMapIdScoped(mapId).stream().filter(SystemNodeEntity::isPlaceholder).count();
        double offsetY = 42 + (existingCount % 4) * 78;

        SystemNodeEntity placeholder = nodeRepo.save(SystemNodeEntity.builder()
                .id(placeholderId)
                .mapId(mapId)
                .x(parentNode.getX() + 340)
                .y(parentNode.getY() + offsetY)
                .systemClass("c3")
                .name(label)
                .placeholder(true)
                .armedForJump(true)
                .placeholderLabel(label)
                .sourceSignatureCode(cleanCode)
                .build());

        String[] pair = {parentNode.getId(), placeholder.getId()};
        Arrays.sort(pair);
        String edgeId = pair[0] + "--" + pair[1];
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
                .sourceSignatureCode(cleanCode)
                .build());

        if (cleanCode != null) {
            sigRepo.findByMapIdAndSystemIdAndSigCode(mapId, parentSystemId, cleanCode).ifPresent(sig -> {
                sig.setLinkedNodeId(placeholder.getId());
                sig.setUpdatedAt(now);
                sigRepo.save(sig);
            });
        }

        return placeholder;
    }

    @Transactional
    public SystemNodeEntity armPlaceholder(String mapId, String placeholderNodeId) {
        SystemNodeEntity placeholder = nodeRepo.findById(placeholderNodeId)
                .orElseThrow(() -> new IllegalArgumentException("Placeholder node not found"));
        if (!mapId.equals(placeholder.getMapId())) {
            throw new IllegalArgumentException("Placeholder does not belong to this map");
        }
        if (!placeholder.isPlaceholder()) {
            throw new IllegalArgumentException("Node is not a placeholder");
        }

        List<SystemConnectionEntity> allEdges = connectionRepo.findByMapIdScoped(mapId);
        List<String> parentIds = allEdges.stream()
                .filter(c -> placeholderNodeId.equals(c.getNodeA()) || placeholderNodeId.equals(c.getNodeB()))
                .map(c -> placeholderNodeId.equals(c.getNodeA()) ? c.getNodeB() : c.getNodeA())
                .toList();

        for (String parentId : parentIds) {
            disarmSiblingPlaceholders(mapId, parentId, placeholderNodeId);
        }

        placeholder.setArmedForJump(true);
        return nodeRepo.save(placeholder);
    }

    @Transactional
    public SystemNodeEntity mergePlaceholderIntoTarget(String mapId, String placeholderNodeId, String targetNodeId) {
        if (placeholderNodeId.equals(targetNodeId)) {
            throw new IllegalArgumentException("Cannot merge a node into itself");
        }
        SystemNodeEntity placeholder = nodeRepo.findById(placeholderNodeId)
                .orElseThrow(() -> new IllegalArgumentException("Placeholder node not found"));
        SystemNodeEntity target = nodeRepo.findById(targetNodeId)
                .orElseThrow(() -> new IllegalArgumentException("Target node not found"));
        if (!mapId.equals(placeholder.getMapId()) || !mapId.equals(target.getMapId())) {
            throw new IllegalArgumentException("Nodes must belong to this map");
        }
        if (!placeholder.isPlaceholder()) {
            throw new IllegalArgumentException("Source node is not a placeholder");
        }
        if (target.isPlaceholder()) {
            throw new IllegalArgumentException("Target node cannot be a placeholder");
        }

        String sigCode = placeholder.getSourceSignatureCode();
        List<SystemConnectionEntity> mapEdges = connectionRepo.findByMapIdScoped(mapId);
        List<SystemConnectionEntity> phEdges = mapEdges.stream()
                .filter(c -> placeholderNodeId.equals(c.getNodeA()) || placeholderNodeId.equals(c.getNodeB()))
                .toList();

        long now = System.currentTimeMillis();
        for (SystemConnectionEntity phEdge : phEdges) {
            String parentId = placeholderNodeId.equals(phEdge.getNodeA()) ? phEdge.getNodeB() : phEdge.getNodeA();
            if (parentId.equals(targetNodeId)) {
                continue;
            }
            String[] pair = {parentId, targetNodeId};
            Arrays.sort(pair);
            String targetEdgeId = pair[0] + "--" + pair[1];
            SystemConnectionEntity targetEdge = connectionRepo.findById(targetEdgeId).orElse(null);
            if (targetEdge != null && sigCode != null && !sigCode.isBlank()) {
                targetEdge.setSourceSignatureCode(sigCode);
                targetEdge.setLastObsAt(now);
                connectionRepo.save(targetEdge);
            }
        }

        List<SystemSignatureEntity> mapSigs = sigRepo.findByMapId(mapId);
        for (SystemSignatureEntity sig : mapSigs) {
            if (placeholderNodeId.equals(sig.getLinkedNodeId())) {
                sig.setLinkedNodeId(targetNodeId);
                sig.setUpdatedAt(now);
                sigRepo.save(sig);
            }
        }

        connectionRepo.deleteAll(phEdges);
        nodeRepo.deleteById(placeholderNodeId);

        return target;
    }

    private void disarmSiblingPlaceholders(String mapId, String parentNodeId, String exceptNodeId) {
        List<String> neighborIds = connectionRepo.findByMapIdScoped(mapId).stream()
                .filter(c -> parentNodeId.equals(c.getNodeA()) || parentNodeId.equals(c.getNodeB()))
                .map(c -> parentNodeId.equals(c.getNodeA()) ? c.getNodeB() : c.getNodeA())
                .filter(id -> exceptNodeId == null || !exceptNodeId.equals(id))
                .toList();
        if (neighborIds.isEmpty()) return;

        List<SystemNodeEntity> siblings = nodeRepo.findAllById(neighborIds);
        for (SystemNodeEntity sib : siblings) {
            if (sib.isPlaceholder() && mapId.equals(sib.getMapId()) && sib.isArmedForJump()) {
                sib.setArmedForJump(false);
                nodeRepo.save(sib);
            }
        }
    }

    @Transactional
    public SystemNodeEntity resolvePlaceholder(String mapId, String placeholderNodeId, long targetSolarSystemId) {
        SystemNodeEntity placeholder = nodeRepo.findById(placeholderNodeId)
                .orElseThrow(() -> new IllegalArgumentException("Placeholder node not found"));
        if (!mapId.equals(placeholder.getMapId())) {
            throw new IllegalArgumentException("Placeholder does not belong to this map");
        }

        SystemCatalogEntity catalog = catalogService.findById(targetSolarSystemId).orElse(null);
        placeholder.setSolarSystemId(targetSolarSystemId);
        placeholder.setPlaceholder(false);
        placeholder.setArmedForJump(false);
        placeholder.setPlaceholderLabel(null);
        if (catalog != null) {
            placeholder.setName(catalog.getName());
            placeholder.setSystemClass(catalog.getSystemClass());
            placeholder.setSecurityStatus(catalog.getSecurityStatus());
            placeholder.setEffect(catalog.getEffect());
            placeholder.setShattered(catalog.getShattered());
            placeholder.setStaticsJson(catalog.getStaticsJson());
            placeholder.setPlanetsJson(catalog.getPlanetsJson());
        } else {
            placeholder.setName("System " + targetSolarSystemId);
            placeholder.setSystemClass(targetSolarSystemId >= 31_000_000L && targetSolarSystemId < 32_000_000L ? "c3" : "ns");
        }
        return nodeRepo.save(placeholder);
    }

    private static String classifySignatureGroup(String groupRaw, String siteName) {
        String combined = (groupRaw + " " + siteName).toLowerCase(Locale.ROOT);
        if (combined.contains("wormhole")) return "WORMHOLE";
        if (combined.contains("relic")) return "RELIC";
        if (combined.contains("data")) return "DATA";
        if (combined.contains("gas")) return "GAS";
        if (combined.contains("combat") || combined.contains("sanctum") || combined.contains("haven") || combined.contains("rally")) return "COMBAT";
        if (combined.contains("ore") || combined.contains("deposit") || combined.contains("asteroid")) return "ORE";
        return "UNKNOWN";
    }

    private static String classifyStructureCategory(String typeName) {
        String lower = typeName.trim().toLowerCase(Locale.ROOT);
        String exact = STRUCTURE_CATEGORIES.get(lower);
        if (exact != null) return exact;
        if (lower.contains("control tower")) return "POS";
        if (lower.contains("astrahus") || lower.contains("fortizar") || lower.contains("keepstar")) return "CITADEL";
        if (lower.contains("raitaru") || lower.contains("azbel") || lower.contains("sotiyo")) return "ENGINEERING";
        if (lower.contains("athanor") || lower.contains("tatara")) return "REFINERY";
        return null;
    }

    private static String extractTicker(String structureName) {
        Matcher m = TICKER_PATTERN.matcher(structureName);
        return m.find() ? m.group(1) : null;
    }
}
