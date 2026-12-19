package fyi.sysmapper.backend.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "maps")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MapWorkspaceEntity {
    @Id
    private String id;

    private String name;
    private Long ownerCharacterId;

    @Enumerated(EnumType.STRING)
    private MapScopeType scopeType;

    private String scopeId;
    private boolean primaryForScope;
    private Long createdAt;
}
