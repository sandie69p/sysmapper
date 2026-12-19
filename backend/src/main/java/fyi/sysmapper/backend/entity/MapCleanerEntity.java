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
@Table(name = "map_cleaners")
@IdClass(MapCleanerId.class)
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MapCleanerEntity {
    @Id
    private String mapId;

    @Id
    private Long characterId;

    private String characterName;
    private Long grantedByCharacterId;
}
