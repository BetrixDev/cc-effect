package com.cceffect.content;

import com.cceffect.peripheral.StatsReaderPeripheral;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;

public final class StatsReaderBlockEntity extends BlockEntity {
    private StatsReaderPeripheral peripheral;

    public StatsReaderBlockEntity(BlockPos pos, BlockState state) {
        super(ModContent.STATS_READER_BE, pos, state);
    }

    public StatsReaderPeripheral peripheral() {
        if (peripheral == null) peripheral = new StatsReaderPeripheral(this);
        return peripheral;
    }
}
