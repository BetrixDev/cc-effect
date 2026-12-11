package com.cceffect.claims;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;

/**
 * A chunk-claims mod, seen from a block. Called on the server thread only. Implementations must
 * answer "not claimed" rather than throw when their mod is not ready.
 */
public interface ClaimProvider {
    /** The claims mod's id, e.g. {@code ftbchunks}; {@code none} when no claims mod is installed. */
    String id();

    Optional<ClaimInfo> claimAt(ServerLevel level, BlockPos pos);

    /** The claim team's members and allies; empty when not claimed. */
    List<ClaimMember> members(ServerLevel level, BlockPos pos);

    /** Whether {@code player} is a member of (or, with {@code includeAllies}, allied to) the claim's team. */
    boolean isTrusted(ServerLevel level, BlockPos pos, UUID player, boolean includeAllies);
}
