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
    name = "system_structures",
    indexes = @Index(name = "idx_sys_structs_map_system", columnList = "mapId,systemId")
)
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SystemStructureEntity {
    @Id
    private String id;

    @Column(nullable = false)
    private String mapId;

    @Column(nullable = false)
    private Long systemId;

    @Column(nullable = false)
    private String typeName;

    @Column(nullable = false)
    private String structureName;

    @Column(nullable = false)
    private String category; // CITADEL, REFINERY, ENGINEERING, POS, OTHER

    private String corporationTicker;
    private Long lastSeenAt;
}
