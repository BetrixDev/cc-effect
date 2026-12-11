package com.cceffect.fabric;

import com.cceffect.CCEffect;
import com.cceffect.ServerHooks;
import com.cceffect.content.ModContent;
import com.cceffect.platform.Platform;
import dan200.computercraft.api.peripheral.PeripheralLookup;
import java.nio.file.Path;
import java.util.function.BiFunction;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.itemgroup.v1.ItemGroupEvents;
import net.fabricmc.fabric.api.message.v1.ServerMessageEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.fabric.api.object.builder.v1.block.entity.FabricBlockEntityTypeBuilder;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;

public final class CCEffectFabric implements ModInitializer {
    @Override
    public void onInitialize() {
        CCEffect.init(new Platform() {
            @Override
            public boolean isModLoaded(String modId) {
                return FabricLoader.getInstance().isModLoaded(modId);
            }

            @Override
            public Path configDir() {
                return FabricLoader.getInstance().getConfigDir();
            }

            @Override
            public <T extends BlockEntity> BlockEntityType<T> blockEntityType(BiFunction<BlockPos, BlockState, T> factory, Block block) {
                return FabricBlockEntityTypeBuilder.create(factory::apply, block).build();
            }
        });

        ModContent.registerBlocks((id, block) -> Registry.register(BuiltInRegistries.BLOCK, id, block));
        ModContent.registerItems((id, item) -> Registry.register(BuiltInRegistries.ITEM, id, item));
        ModContent.registerBlockEntities((id, type) -> Registry.register(BuiltInRegistries.BLOCK_ENTITY_TYPE, id, type));

        PeripheralLookup.get().registerForBlockEntity((entity, side) -> entity.peripheral(), ModContent.STATS_READER_BE);
        PeripheralLookup.get().registerForBlockEntity((entity, side) -> entity.peripheral(), ModContent.CLAIM_LINK_BE);

        ItemGroupEvents.modifyEntriesEvent(CreativeModeTabs.FUNCTIONAL_BLOCKS).register(entries -> {
            entries.accept(ModContent.STATS_READER_ITEM);
            entries.accept(ModContent.CLAIM_LINK_ITEM);
        });

        ServerLifecycleEvents.SERVER_STARTED.register(ServerHooks::started);
        ServerLifecycleEvents.SERVER_STOPPED.register(ServerHooks::stopped);
        ServerTickEvents.END_SERVER_TICK.register(ServerHooks::tick);
        ServerPlayConnectionEvents.DISCONNECT.register((handler, server) -> ServerHooks.loggedOut(handler.player));
        ServerMessageEvents.CHAT_MESSAGE.register((message, sender, params) -> ServerHooks.chat(sender, message.signedContent()));
    }
}
