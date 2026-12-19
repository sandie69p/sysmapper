package fyi.sysmapper.backend.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "map_permissions")
@IdClass(MapPermissionId.class)
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MapPermissionEntity {
    @Id
    private String mapId;

    @Id
    private Long characterId;

    private String characterName;
    private boolean canView;
    private boolean canMap;
    private boolean canClear;
    private Long grantedByCharacterId;
}
