package com.cceffect.claims.ftb;

import com.cceffect.claims.ClaimInfo;
import com.cceffect.claims.ClaimMember;
import com.cceffect.claims.ClaimProvider;
import dev.ftb.mods.ftbchunks.api.ClaimedChunk;
import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import dev.ftb.mods.ftbteams.api.TeamRank;
import dev.ftb.mods.ftbteams.api.property.TeamProperties;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;

/** FTB Chunks claims, with FTB Teams for members, ranks and allies. Only loaded when both are installed. */
public final class FtbClaimProvider implements ClaimProvider {
    @Override
    public String id() {
        return "ftbchunks";
    }

    private static Optional<ClaimedChunk> chunk(ServerLevel level, BlockPos pos) {
        var api = FTBChunksAPI.api();
        if (api == null || !api.isManagerLoaded()) return Optional.empty();
        var chunk = api.getManager().getChunk(new ChunkDimPos(level, pos));
        return chunk == null || chunk.getTeamData() == null ? Optional.empty() : Optional.of(chunk);
    }

    @Override
    public Optional<ClaimInfo> claimAt(ServerLevel level, BlockPos pos) {
        return chunk(level, pos).map(chunk -> {
            var team = chunk.getTeamData().getTeam();
            var color = team.getProperty(TeamProperties.COLOR);
            return new ClaimInfo(
                team.getId(),
                team.getName().getString(),
                color == null ? 0xFFFFFF : color.rgb() & 0xFFFFFF,
                team.isPartyTeam(),
                chunk.isForceLoaded()
            );
        });
    }

    @Override
    public List<ClaimMember> members(ServerLevel level, BlockPos pos) {
        return chunk(level, pos).map(chunk -> {
            var team = chunk.getTeamData().getTeam();
            var members = new ArrayList<ClaimMember>();
            for (var uuid : team.getMembers()) members.add(new ClaimMember(uuid, team.getRankForPlayer(uuid).getSerializedName()));
            for (var entry : team.getPlayersByRank(TeamRank.ALLY).entrySet()) {
                if (entry.getValue() == TeamRank.ALLY) members.add(new ClaimMember(entry.getKey(), TeamRank.ALLY.getSerializedName()));
            }
            return (List<ClaimMember>) members;
        }).orElse(List.of());
    }

    @Override
    public boolean isTrusted(ServerLevel level, BlockPos pos, UUID player, boolean includeAllies) {
        return chunk(level, pos)
            .map(ClaimedChunk::getTeamData)
            .map(data -> data.isTeamMember(player) || (includeAllies && data.isAlly(player)))
            .orElse(false);
    }
}
