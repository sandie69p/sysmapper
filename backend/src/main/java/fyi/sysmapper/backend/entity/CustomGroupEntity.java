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
@Table(name = "custom_groups")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CustomGroupEntity {
    @Id
    private String id;

    private String name;
    private Long ownerCharacterId;

    @Column(unique = true)
    private String inviteCode;

    private Long createdAt;
}
