package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.SystemCatalogEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SystemCatalogRepository extends JpaRepository<SystemCatalogEntity, Long> {
    Optional<SystemCatalogEntity> findByNameLower(String nameLower);
}
