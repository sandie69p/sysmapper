package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.MapCleanerEntity;
import fyi.sysmapper.backend.entity.MapCleanerId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MapCleanerRepository extends JpaRepository<MapCleanerEntity, MapCleanerId> {
    List<MapCleanerEntity> findByMapId(String mapId);
    boolean existsByMapIdAndCharacterId(String mapId, Long characterId);
    void deleteByMapIdAndCharacterId(String mapId, Long characterId);
    void deleteByMapId(String mapId);
}
