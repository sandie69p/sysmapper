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
@Table(name = "map_nodes")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SystemNodeEntity {
    @Id
    private String id;

    @Column(columnDefinition = "varchar(255) default 'default'")
    @Builder.Default
    private String mapId = "default";

    private Long solarSystemId;
    private double x;
    private double y;
    private String systemClass;
    private Double securityStatus;
    private String alias;
    private String name;
    private String effect;
    private String shattered;
    private String status;
    private boolean currentLocation;
    private boolean home;
    private boolean hasStructure;
    private boolean danger;
    private String badge;

    @Column(columnDefinition = "TEXT")
    private String staticsJson;

    @Column(columnDefinition = "TEXT")
    private String wanderingJson;

    @Column(columnDefinition = "TEXT")
    private String planetsJson;

    @Column(columnDefinition = "boolean default false")
    @Builder.Default
    private Boolean placeholder = false;

    @Column(columnDefinition = "boolean default false")
    @Builder.Default
    private Boolean armedForJump = false;

    private String placeholderLabel;
    private String sourceSignatureCode;

    public boolean isPlaceholder() {
        return Boolean.TRUE.equals(placeholder);
    }

    public boolean isArmedForJump() {
        return Boolean.TRUE.equals(armedForJump);
    }
}
