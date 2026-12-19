package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.CharacterSessionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CharacterSessionRepository extends JpaRepository<CharacterSessionEntity, Long> {
    List<CharacterSessionEntity> findByActiveTrue();
    List<CharacterSessionEntity> findBySessionOwnerIdAndActiveTrue(String sessionOwnerId);
    List<CharacterSessionEntity> findByCorporationId(Long corporationId);
    List<CharacterSessionEntity> findByAllianceId(Long allianceId);
    List<CharacterSessionEntity> findByCharacterIdIn(List<Long> characterIds);
    List<CharacterSessionEntity> findByActiveMapId(String activeMapId);
    List<CharacterSessionEntity> findByConnectedMapId(String connectedMapId);
    List<CharacterSessionEntity> findByConnectedMapIdAndActiveTrue(String connectedMapId);
}
