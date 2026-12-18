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
    name = "system_catalog",
    indexes = @Index(name = "idx_system_catalog_name_lower", columnList = "nameLower")
)
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SystemCatalogEntity {
    @Id
    private Long solarSystemId;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String nameLower;

    private double securityStatus;
    private String regionName;
    private String systemClass;
    private String effect;
    private String shattered;

    @Column(columnDefinition = "TEXT")
    private String staticsJson;

    @Column(columnDefinition = "TEXT")
    private String planetsJson;
}
