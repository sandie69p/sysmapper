package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.MapPermissionEntity;
import fyi.sysmapper.backend.entity.MapPermissionId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MapPermissionRepository extends JpaRepository<MapPermissionEntity, MapPermissionId> {
    List<MapPermissionEntity> findByMapId(String mapId);
    void deleteByMapId(String mapId);
    void deleteByMapIdAndCharacterId(String mapId, Long characterId);
}
