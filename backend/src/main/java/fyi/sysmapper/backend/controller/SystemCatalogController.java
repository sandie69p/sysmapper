package fyi.sysmapper.backend.controller;

import fyi.sysmapper.backend.service.SystemCatalogService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/systems")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class SystemCatalogController {

    private final SystemCatalogService catalogService;

    @GetMapping("/by-id")
    public ResponseEntity<Map<String, Object>> byId(@RequestParam("id") long solarSystemId) {
        return catalogService.findById(solarSystemId)
                .map(catalogService::toDto)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/by-name")
    public ResponseEntity<Map<String, Object>> byName(@RequestParam("name") String name) {
        return catalogService.findByName(name)
                .map(catalogService::toDto)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/has-gate")
    public Map<String, Object> hasGate(@RequestParam("a") long sysIdA, @RequestParam("b") long sysIdB) {
        return Map.of("isStargate", catalogService.hasStargateLink(sysIdA, sysIdB));
    }

    @GetMapping("/search")
    public List<Map<String, Object>> search(@RequestParam("q") String query) {
        return catalogService.searchByName(query, 15).stream()
                .map(catalogService::toDto)
                .toList();
    }
}
