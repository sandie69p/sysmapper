package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.SystemStructureEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface SystemStructureRepository extends JpaRepository<SystemStructureEntity, String> {
    List<SystemStructureEntity> findByMapIdAndSystemIdOrderByCategoryAscStructureNameAsc(String mapId, Long systemId);
    List<SystemStructureEntity> findByMapId(String mapId);
    Optional<SystemStructureEntity> findByMapIdAndSystemIdAndTypeNameAndStructureName(
            String mapId, Long systemId, String typeName, String structureName);

    @Modifying
    @Query("DELETE FROM SystemStructureEntity s WHERE s.mapId = :mapId")
    void deleteByMapId(@Param("mapId") String mapId);
}
