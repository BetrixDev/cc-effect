package com.cceffect.platform;

import java.nio.file.Path;
import java.util.function.BiFunction;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;

/** What the common code needs from the mod loader. */
public interface Platform {
    boolean isModLoaded(String modId);

    Path configDir();

    /** Vanilla's block entity factory type is not public outside NeoForge, so each loader builds the type. */
    <T extends BlockEntity> BlockEntityType<T> blockEntityType(BiFunction<BlockPos, BlockState, T> factory, Block block);
}
