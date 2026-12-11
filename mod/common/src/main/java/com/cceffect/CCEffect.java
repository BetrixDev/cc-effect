package com.cceffect;

import com.cceffect.config.CCEffectConfig;
import com.cceffect.platform.Platform;
import net.minecraft.resources.ResourceLocation;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class CCEffect {
    public static final String MOD_ID = "cceffect";
    public static final Logger LOG = LoggerFactory.getLogger("CC: Effect Peripherals");

    private static Platform platform;
    private static CCEffectConfig config = new CCEffectConfig();

    private CCEffect() {
    }

    public static void init(Platform loader) {
        platform = loader;
        config = CCEffectConfig.load(loader.configDir().resolve(MOD_ID + ".json"));
    }

    public static Platform platform() {
        return platform;
    }

    public static CCEffectConfig config() {
        return config;
    }

    public static ResourceLocation id(String path) {
        return ResourceLocation.fromNamespaceAndPath(MOD_ID, path);
    }
}
