package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.SystemNodeEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SystemNodeRepository extends JpaRepository<SystemNodeEntity, String> {
    Optional<SystemNodeEntity> findBySolarSystemId(Long solarSystemId);
}
