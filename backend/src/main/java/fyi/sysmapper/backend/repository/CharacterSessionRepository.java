package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CharacterSessionRepository extends JpaRepository<CharacterSessionEntity, Long> {
    List<CharacterSessionEntity> findByActiveTrue();
}
