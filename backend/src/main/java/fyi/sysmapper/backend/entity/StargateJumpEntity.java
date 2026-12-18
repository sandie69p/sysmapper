package fyi.sysmapper.backend.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "stargate_jumps")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StargateJumpEntity {
    @Id
    private String edgeKey;

    private Long systemA;
    private Long systemB;
}
