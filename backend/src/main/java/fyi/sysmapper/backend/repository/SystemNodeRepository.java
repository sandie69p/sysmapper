package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.SystemNodeEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface SystemNodeRepository extends JpaRepository<SystemNodeEntity, String> {
    Optional<SystemNodeEntity> findBySolarSystemId(Long solarSystemId);

    @Query("SELECT n FROM SystemNodeEntity n WHERE n.mapId = :mapId OR (:mapId = 'default' AND n.mapId IS NULL)")
    List<SystemNodeEntity> findByMapIdScoped(@Param("mapId") String mapId);

    @Query("SELECT n FROM SystemNodeEntity n WHERE n.solarSystemId = :solarSystemId AND (n.mapId = :mapId OR (:mapId = 'default' AND n.mapId IS NULL))")
    Optional<SystemNodeEntity> findBySolarSystemIdAndMapIdScoped(@Param("solarSystemId") Long solarSystemId, @Param("mapId") String mapId);

    @Modifying
    @Query("DELETE FROM SystemNodeEntity n WHERE n.mapId = :mapId OR (:mapId = 'default' AND n.mapId IS NULL)")
    void deleteByMapIdScoped(@Param("mapId") String mapId);
}
