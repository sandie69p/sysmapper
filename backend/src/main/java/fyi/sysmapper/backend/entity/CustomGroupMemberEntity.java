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
@Table(name = "custom_group_members")
@IdClass(CustomGroupMemberId.class)
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CustomGroupMemberEntity {
    @Id
    private String groupId;

    @Id
    private Long characterId;

    private String role;
}
