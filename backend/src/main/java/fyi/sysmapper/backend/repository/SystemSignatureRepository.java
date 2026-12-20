package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.SystemSignatureEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface SystemSignatureRepository extends JpaRepository<SystemSignatureEntity, String> {
    List<SystemSignatureEntity> findByMapIdAndSystemIdOrderBySigCodeAsc(String mapId, Long systemId);
    List<SystemSignatureEntity> findByMapId(String mapId);
    Optional<SystemSignatureEntity> findByMapIdAndSystemIdAndSigCode(String mapId, Long systemId, String sigCode);

    @Modifying
    @Query("DELETE FROM SystemSignatureEntity s WHERE s.mapId = :mapId")
    void deleteByMapId(@Param("mapId") String mapId);
}
