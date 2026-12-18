package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.SystemConnectionEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface SystemConnectionRepository extends JpaRepository<SystemConnectionEntity, String> {
    @Query("SELECT c FROM SystemConnectionEntity c WHERE c.mapId = :mapId OR (:mapId = 'default' AND c.mapId IS NULL)")
    List<SystemConnectionEntity> findByMapIdScoped(@Param("mapId") String mapId);

    @Modifying
    @Query("DELETE FROM SystemConnectionEntity c WHERE c.mapId = :mapId OR (:mapId = 'default' AND c.mapId IS NULL)")
    void deleteByMapIdScoped(@Param("mapId") String mapId);
}
