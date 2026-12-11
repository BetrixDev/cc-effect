package com.cceffect.stats;

import java.util.Map;
import java.util.UUID;

/** One player's stats: stat type id to stat id to value, only non-zero values. */
public record PlayerStats(UUID uuid, String name, boolean online, Map<String, Map<String, Integer>> stats) {
    public int get(String type, String id) {
        var group = stats.get(type);
        if (group == null) return 0;
        return group.getOrDefault(id, 0);
    }
}
