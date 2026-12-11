package com.cceffect.stats;

import java.util.Locale;

public final class StatIds {
    private StatIds() {
    }

    /** {@code play_time} and {@code minecraft:play_time} are the same id. */
    public static String normalise(String id) {
        var lower = id.trim().toLowerCase(Locale.ROOT);
        return lower.indexOf(':') < 0 ? "minecraft:" + lower : lower;
    }
}
