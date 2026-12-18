package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.CustomGroupMemberEntity;
import fyi.sysmapper.backend.entity.CustomGroupMemberId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CustomGroupMemberRepository extends JpaRepository<CustomGroupMemberEntity, CustomGroupMemberId> {
    List<CustomGroupMemberEntity> findByCharacterId(Long characterId);
    List<CustomGroupMemberEntity> findByGroupId(String groupId);
}
