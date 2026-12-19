package fyi.sysmapper.backend.entity;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "character_sessions")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CharacterSessionEntity {
    @Id
    private Long characterId;

    private String characterName;

    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    @Column(columnDefinition = "TEXT")
    private String accessToken;

    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    @Column(columnDefinition = "TEXT")
    private String refreshToken;

    private Long expiresAt;
    private boolean online;
    private Long currentSystemId;
    private Long previousSystemId;
    private boolean active;

    private Long corporationId;
    private Long allianceId;
    private String activeMapId;
    private String connectedMapId;
    private String sessionOwnerId;
}
