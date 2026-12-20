package fyi.sysmapper.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Entity
@Table(
    name = "system_signatures",
    indexes = @Index(name = "idx_sys_sigs_map_system", columnList = "mapId,systemId")
)
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SystemSignatureEntity {
    @Id
    private String id;

    @Column(nullable = false)
    private String mapId;

    @Column(nullable = false)
    private Long systemId;

    @Column(nullable = false)
    private String sigCode;

    @Column(nullable = false)
    private String groupType; // WORMHOLE, RELIC, DATA, GAS, COMBAT, ORE, UNKNOWN

    private String siteName;
    private String signalStrength;
    private String linkedNodeId;
    private Long scannedAt;
    private Long updatedAt;
}
