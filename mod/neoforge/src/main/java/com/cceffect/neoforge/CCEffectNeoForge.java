package com.cceffect.neoforge;

import com.cceffect.CCEffect;
import com.cceffect.ServerHooks;
import com.cceffect.content.ModContent;
import com.cceffect.platform.Platform;
import dan200.computercraft.api.peripheral.PeripheralCapability;
import java.nio.file.Path;
import java.util.Set;
import java.util.function.BiFunction;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.Registries;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockState;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.ModList;
import net.neoforged.fml.common.Mod;
import net.neoforged.fml.loading.FMLPaths;
import net.neoforged.neoforge.capabilities.RegisterCapabilitiesEvent;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.BuildCreativeModeTabContentsEvent;
import net.neoforged.neoforge.event.ServerChatEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.neoforge.event.server.ServerStoppedEvent;
import net.neoforged.neoforge.event.tick.ServerTickEvent;
import net.neoforged.neoforge.registries.RegisterEvent;

@Mod(CCEffect.MOD_ID)
public final class CCEffectNeoForge {
    public CCEffectNeoForge(IEventBus modBus) {
        CCEffect.init(new Platform() {
            @Override
            public boolean isModLoaded(String modId) {
                return ModList.get().isLoaded(modId);
            }

            @Override
            public Path configDir() {
                return FMLPaths.CONFIGDIR.get();
            }

            @Override
            public <T extends BlockEntity> BlockEntityType<T> blockEntityType(BiFunction<BlockPos, BlockState, T> factory, Block block) {
                return new BlockEntityType<>(factory::apply, Set.of(block), null);
            }
        });

        modBus.addListener(RegisterEvent.class, event -> {
            event.register(Registries.BLOCK, helper -> ModContent.registerBlocks(helper::register));
            event.register(Registries.ITEM, helper -> ModContent.registerItems(helper::register));
            event.register(Registries.BLOCK_ENTITY_TYPE, helper -> ModContent.registerBlockEntities(helper::register));
        });
        modBus.addListener(RegisterCapabilitiesEvent.class, event -> {
            event.registerBlockEntity(PeripheralCapability.get(), ModContent.STATS_READER_BE, (entity, side) -> entity.peripheral());
            event.registerBlockEntity(PeripheralCapability.get(), ModContent.CLAIM_LINK_BE, (entity, side) -> entity.peripheral());
        });
        modBus.addListener(BuildCreativeModeTabContentsEvent.class, event -> {
            if (event.getTabKey() == CreativeModeTabs.FUNCTIONAL_BLOCKS) {
                event.accept(ModContent.STATS_READER_ITEM);
                event.accept(ModContent.CLAIM_LINK_ITEM);
            }
        });

        var bus = NeoForge.EVENT_BUS;
        bus.addListener(ServerStartedEvent.class, event -> ServerHooks.started(event.getServer()));
        bus.addListener(ServerStoppedEvent.class, event -> ServerHooks.stopped(event.getServer()));
        bus.addListener(ServerTickEvent.Post.class, event -> ServerHooks.tick(event.getServer()));
        bus.addListener(PlayerEvent.PlayerLoggedOutEvent.class, event -> {
            if (event.getEntity() instanceof ServerPlayer player) ServerHooks.loggedOut(player);
        });
        bus.addListener(EventPriority.LOWEST, false, ServerChatEvent.class, event -> ServerHooks.chat(event.getPlayer(), event.getRawText()));
    }
}
