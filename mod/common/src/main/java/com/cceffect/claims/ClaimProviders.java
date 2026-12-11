package com.cceffect.claims;

import com.cceffect.CCEffect;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;

/** Picks the claims mod to use, once, the first time it is needed. */
public final class ClaimProviders {
    public static final ClaimProvider NONE = new ClaimProvider() {
        @Override
        public String id() {
            return "none";
        }

        @Override
        public Optional<ClaimInfo> claimAt(ServerLevel level, BlockPos pos) {
            return Optional.empty();
        }

        @Override
        public List<ClaimMember> members(ServerLevel level, BlockPos pos) {
            return List.of();
        }

        @Override
        public boolean isTrusted(ServerLevel level, BlockPos pos, UUID player, boolean includeAllies) {
            return false;
        }
    };

    private static ClaimProvider provider;

    private ClaimProviders() {
    }

    public static ClaimProvider get() {
        if (provider == null) provider = detect();
        return provider;
    }

    private static ClaimProvider detect() {
        var platform = CCEffect.platform();
        if (platform.isModLoaded("ftbchunks") && platform.isModLoaded("ftbteams")) {
            try {
                return FtbHolder.create();
            } catch (LinkageError e) {
                CCEffect.LOG.error("FTB Chunks is installed but its API could not be loaded; claims are disabled", e);
            }
        }
        return NONE;
    }

    private static final class FtbHolder {
        static ClaimProvider create() {
            return new com.cceffect.claims.ftb.FtbClaimProvider();
        }
    }
}
