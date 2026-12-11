package com.cceffect.content;

import com.cceffect.peripheral.ClaimLinkPeripheral;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;

public final class ClaimLinkBlockEntity extends BlockEntity {
    private ClaimLinkPeripheral peripheral;

    public ClaimLinkBlockEntity(BlockPos pos, BlockState state) {
        super(ModContent.CLAIM_LINK_BE, pos, state);
    }

    public ClaimLinkPeripheral peripheral() {
        if (peripheral == null) peripheral = new ClaimLinkPeripheral(this);
        return peripheral;
    }

    @Override
    public void setRemoved() {
        super.setRemoved();
        if (peripheral != null) peripheral.close();
    }

    public static void serverTick(Level level, BlockPos pos, BlockState state, ClaimLinkBlockEntity entity) {
        if (entity.peripheral != null && level.getGameTime() % 20 == 0) entity.peripheral.checkClaim();
    }
}
