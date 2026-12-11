package com.cceffect.content;

import com.cceffect.CCEffect;
import java.util.function.BiConsumer;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.material.MapColor;

/**
 * The mod's blocks, items and block entity types. Each loader calls the {@code register*} methods from
 * its own registration hook, in this order: blocks, items, block entities.
 */
public final class ModContent {
    public static StatsReaderBlock STATS_READER;
    public static ClaimLinkBlock CLAIM_LINK;
    public static BlockItem STATS_READER_ITEM;
    public static BlockItem CLAIM_LINK_ITEM;
    public static BlockEntityType<StatsReaderBlockEntity> STATS_READER_BE;
    public static BlockEntityType<ClaimLinkBlockEntity> CLAIM_LINK_BE;

    private ModContent() {
    }

    private static BlockBehaviour.Properties properties(MapColor color) {
        return BlockBehaviour.Properties.of().mapColor(color).strength(2.0f).sound(SoundType.METAL).requiresCorrectToolForDrops();
    }

    public static void registerBlocks(BiConsumer<ResourceLocation, Block> register) {
        STATS_READER = new StatsReaderBlock(properties(MapColor.COLOR_LIGHT_BLUE));
        CLAIM_LINK = new ClaimLinkBlock(properties(MapColor.COLOR_GREEN));
        register.accept(CCEffect.id("stats_reader"), STATS_READER);
        register.accept(CCEffect.id("claim_link"), CLAIM_LINK);
    }

    public static void registerItems(BiConsumer<ResourceLocation, Item> register) {
        STATS_READER_ITEM = new BlockItem(STATS_READER, new Item.Properties());
        CLAIM_LINK_ITEM = new BlockItem(CLAIM_LINK, new Item.Properties());
        register.accept(CCEffect.id("stats_reader"), STATS_READER_ITEM);
        register.accept(CCEffect.id("claim_link"), CLAIM_LINK_ITEM);
    }

    public static void registerBlockEntities(BiConsumer<ResourceLocation, BlockEntityType<?>> register) {
        var platform = CCEffect.platform();
        STATS_READER_BE = platform.blockEntityType(StatsReaderBlockEntity::new, STATS_READER);
        CLAIM_LINK_BE = platform.blockEntityType(ClaimLinkBlockEntity::new, CLAIM_LINK);
        register.accept(CCEffect.id("stats_reader"), STATS_READER_BE);
        register.accept(CCEffect.id("claim_link"), CLAIM_LINK_BE);
    }
}
