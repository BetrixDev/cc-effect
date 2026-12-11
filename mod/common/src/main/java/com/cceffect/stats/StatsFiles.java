package com.cceffect.stats;

import com.cceffect.CCEffect;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Reads the {@code world/stats/<uuid>.json} files vanilla writes for every player who has played. */
public final class StatsFiles {
    private StatsFiles() {
    }

    public static Map<UUID, Map<String, Map<String, Integer>>> read(Path dir, Set<UUID> skip) {
        var result = new HashMap<UUID, Map<String, Map<String, Integer>>>();
        if (!Files.isDirectory(dir)) return result;
        try (var files = Files.newDirectoryStream(dir, "*.json")) {
            for (var file : files) {
                var name = file.getFileName().toString();
                UUID uuid;
                try {
                    uuid = UUID.fromString(name.substring(0, name.length() - ".json".length()));
                } catch (IllegalArgumentException e) {
                    continue;
                }
                if (skip.contains(uuid)) continue;
                try {
                    var stats = parse(Files.readString(file));
                    if (stats != null) result.put(uuid, stats);
                } catch (IOException | RuntimeException e) {
                    CCEffect.LOG.debug("Skipping unreadable stats file {}", file, e);
                }
            }
        } catch (IOException e) {
            CCEffect.LOG.warn("Could not list {}", dir, e);
        }
        return result;
    }

    /** {@code {"stats": {"minecraft:custom": {"minecraft:play_time": 1234}}, "DataVersion": 3955}}. */
    public static Map<String, Map<String, Integer>> parse(String json) {
        JsonElement root = JsonParser.parseString(json);
        if (!root.isJsonObject()) return null;
        JsonElement stats = root.getAsJsonObject().get("stats");
        if (stats == null || !stats.isJsonObject()) return null;
        var result = new HashMap<String, Map<String, Integer>>();
        for (var type : stats.getAsJsonObject().entrySet()) {
            if (!type.getValue().isJsonObject()) continue;
            var group = new HashMap<String, Integer>();
            for (var stat : ((JsonObject) type.getValue()).entrySet()) {
                if (!stat.getValue().isJsonPrimitive() || !stat.getValue().getAsJsonPrimitive().isNumber()) continue;
                int value = stat.getValue().getAsInt();
                if (value != 0) group.put(stat.getKey(), value);
            }
            if (!group.isEmpty()) result.put(type.getKey(), group);
        }
        return result;
    }
}
