package fyi.sysmapper.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "map_edges")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SystemConnectionEntity {
    @Id
    private String id;

    @Column(columnDefinition = "varchar(255) default 'default'")
    @Builder.Default
    private String mapId = "default";

    private String nodeA;
    private String nodeB;
    private String connectionType;
    private String whCode;
    private String lifetime;
    private String mass;
    private Long minExpiresAt;
    private Long maxExpiresAt;
    private Long lastObsAt;
    private String observedState;
    private String sourceSignatureCode;
}
