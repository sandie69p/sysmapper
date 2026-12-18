package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.SystemConnectionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SystemConnectionRepository extends JpaRepository<SystemConnectionEntity, String> {
}
