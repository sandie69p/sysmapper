package fyi.sysmapper.backend.repository;

import fyi.sysmapper.backend.entity.StargateJumpEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StargateJumpRepository extends JpaRepository<StargateJumpEntity, String> {
}
