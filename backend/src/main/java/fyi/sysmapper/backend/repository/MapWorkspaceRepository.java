package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.MapScopeType;
import fyi.sysmapper.backend.entity.MapWorkspaceEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MapWorkspaceRepository extends JpaRepository<MapWorkspaceEntity, String> {
    List<MapWorkspaceEntity> findByScopeTypeAndScopeId(MapScopeType scopeType, String scopeId);
    List<MapWorkspaceEntity> findByScopeTypeAndScopeIdIn(MapScopeType scopeType, List<String> scopeIds);
    List<MapWorkspaceEntity> findByOwnerCharacterId(Long ownerCharacterId);
}
