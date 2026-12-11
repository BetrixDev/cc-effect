package com.cceffect.config;

import com.cceffect.CCEffect;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonParseException;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Server config, read from {@code config/cceffect.json}. Missing fields keep their defaults, and the
 * file is rewritten with every field so admins can see what exists.
 */
public final class CCEffectConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();

    /** List players whose stats exist only on disk (they are offline). */
    public boolean includeOfflinePlayers = true;
    /** How often the stats cache is rebuilt, in seconds. */
    public int refreshSeconds = 60;
    /** Player names or UUIDs never listed by the Stats Reader. */
    public List<String> hiddenPlayers = new ArrayList<>();
    /** Stat types never exposed, e.g. {@code minecraft:custom}. */
    public List<String> deniedStatTypes = new ArrayList<>();
    /** Single stats never exposed, as {@code type/id}, e.g. {@code minecraft:custom/minecraft:leave_game}. */
    public List<String> deniedStats = new ArrayList<>();
    /** Whether a Claim Link hears chat from the claim team's allies as well as its members. */
    public boolean chatIncludesAllies = true;

    public static CCEffectConfig load(Path file) {
        var config = new CCEffectConfig();
        try {
            if (Files.exists(file)) {
                var read = GSON.fromJson(Files.readString(file), CCEffectConfig.class);
                if (read != null) config = read;
            }
        } catch (IOException | JsonParseException e) {
            CCEffect.LOG.error("Could not read {}, using defaults", file, e);
            return config.normalised();
        }
        config = config.normalised();
        try {
            Files.createDirectories(file.getParent());
            Files.writeString(file, GSON.toJson(config));
        } catch (IOException e) {
            CCEffect.LOG.warn("Could not write {}", file, e);
        }
        return config;
    }

    private CCEffectConfig normalised() {
        if (hiddenPlayers == null) hiddenPlayers = new ArrayList<>();
        if (deniedStatTypes == null) deniedStatTypes = new ArrayList<>();
        if (deniedStats == null) deniedStats = new ArrayList<>();
        if (refreshSeconds < 5) refreshSeconds = 5;
        return this;
    }

    public boolean isHidden(UUID uuid, String name) {
        for (var entry : hiddenPlayers) {
            if (entry.equalsIgnoreCase(name) || entry.equalsIgnoreCase(uuid.toString())) return true;
        }
        return false;
    }

    public boolean isDenied(String type, String id) {
        return deniedStatTypes.contains(type) || deniedStats.contains(type + "/" + id);
    }
}
