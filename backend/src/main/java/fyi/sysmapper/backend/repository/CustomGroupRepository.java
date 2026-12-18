package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.CustomGroupEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CustomGroupRepository extends JpaRepository<CustomGroupEntity, String> {
    Optional<CustomGroupEntity> findByInviteCode(String inviteCode);
    List<CustomGroupEntity> findByIdIn(List<String> ids);
}
