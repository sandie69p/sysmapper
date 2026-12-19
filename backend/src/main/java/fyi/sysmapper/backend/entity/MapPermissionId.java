package fyi.sysmapper.backend.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.io.Serializable;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class MapPermissionId implements Serializable {
    private String mapId;
    private Long characterId;
}
