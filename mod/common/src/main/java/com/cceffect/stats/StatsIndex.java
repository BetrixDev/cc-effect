package com.cceffect.stats;

import com.cceffect.CCEffect;
import com.cceffect.config.CCEffectConfig;
import com.mojang.authlib.GameProfile;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.stats.StatType;
import net.minecraft.stats.StatsCounter;
import net.minecraft.world.level.storage.LevelResource;

/**
 * The server-wide stats cache. Online players are copied from their live counters on the server
 * thread; offline players are read from {@code world/stats} on a background thread. The finished
 * snapshot is published on the server thread and every listener is told.
 */
public final class StatsIndex {
    private static final ExecutorService IO = Executors.newSingleThreadExecutor(runnable -> {
        var thread = new Thread(runnable, "cceffect-stats");
        thread.setDaemon(true);
        return thread;
    });

    private static final Set<Consumer<StatsSnapshot>> LISTENERS = new CopyOnWriteArraySet<>();
    private static volatile StatsSnapshot snapshot = StatsSnapshot.EMPTY;
    private static boolean refreshing;
    private static int ticksUntilRefresh;

    private StatsIndex() {
    }

    public static StatsSnapshot snapshot() {
        return snapshot;
    }

    public static void listen(Consumer<StatsSnapshot> listener) {
        LISTENERS.add(listener);
    }

    public static void unlisten(Consumer<StatsSnapshot> listener) {
        LISTENERS.remove(listener);
    }

    public static void started(MinecraftServer server) {
        snapshot = StatsSnapshot.EMPTY;
        refreshing = false;
        ticksUntilRefresh = 0;
    }

    public static void stopped() {
        snapshot = StatsSnapshot.EMPTY;
        LISTENERS.clear();
    }

    public static void tick(MinecraftServer server) {
        if (--ticksUntilRefresh > 0) return;
        ticksUntilRefresh = CCEffect.config().refreshSeconds * 20;
        refresh(server);
    }

    /** Refresh within a second, e.g. after a player logs out and their stats file is saved. */
    public static void refreshSoon() {
        ticksUntilRefresh = Math.min(ticksUntilRefresh, 20);
    }

    private static void refresh(MinecraftServer server) {
        if (refreshing) return;
        refreshing = true;
        var config = CCEffect.config();
        var online = new HashMap<UUID, PlayerStats>();
        for (var player : server.getPlayerList().getPlayers()) {
            var name = player.getGameProfile().getName();
            if (config.isHidden(player.getUUID(), name)) continue;
            online.put(player.getUUID(), new PlayerStats(player.getUUID(), name, true, live(player, config)));
        }
        var dir = server.getWorldPath(LevelResource.PLAYER_STATS_DIR);
        var skip = Set.copyOf(online.keySet());

        CompletableFuture
            .supplyAsync(() -> config.includeOfflinePlayers ? StatsFiles.read(dir, skip) : Map.<UUID, Map<String, Map<String, Integer>>>of(), IO)
            .thenAcceptAsync(offline -> publish(server, config, online, offline), server)
            .whenComplete((ignored, error) -> {
                if (error != null) CCEffect.LOG.error("Stats refresh failed", error);
                server.execute(() -> refreshing = false);
            });
    }

    private static void publish(
        MinecraftServer server,
        CCEffectConfig config,
        Map<UUID, PlayerStats> online,
        Map<UUID, Map<String, Map<String, Integer>>> offline
    ) {
        var players = new HashMap<>(online);
        var profiles = server.getProfileCache();
        offline.forEach((uuid, stats) -> {
            var name = profiles == null ? uuid.toString() : profiles.get(uuid).map(GameProfile::getName).orElse(uuid.toString());
            if (config.isHidden(uuid, name)) return;
            players.put(uuid, new PlayerStats(uuid, name, false, filter(stats, config)));
        });
        var next = new StatsSnapshot(System.currentTimeMillis(), players);
        snapshot = next;
        for (var listener : LISTENERS) listener.accept(next);
    }

    private static Map<String, Map<String, Integer>> live(ServerPlayer player, CCEffectConfig config) {
        var stats = new HashMap<String, Map<String, Integer>>();
        var counter = player.getStats();
        for (var type : BuiltInRegistries.STAT_TYPE) collect(type, counter, config, stats);
        return stats;
    }

    private static <T> void collect(StatType<T> type, StatsCounter counter, CCEffectConfig config, Map<String, Map<String, Integer>> into) {
        var typeKey = BuiltInRegistries.STAT_TYPE.getKey(type);
        if (typeKey == null) return;
        var typeId = typeKey.toString();
        if (config.deniedStatTypes.contains(typeId)) return;
        var registry = type.getRegistry();
        Map<String, Integer> group = null;
        for (T value : registry) {
            if (!type.contains(value)) continue;
            int count = counter.getValue(type.get(value));
            if (count == 0) continue;
            var key = registry.getKey(value);
            if (key == null || config.isDenied(typeId, key.toString())) continue;
            if (group == null) group = new HashMap<>();
            group.put(key.toString(), count);
        }
        if (group != null) into.put(typeId, group);
    }

    private static Map<String, Map<String, Integer>> filter(Map<String, Map<String, Integer>> stats, CCEffectConfig config) {
        if (config.deniedStatTypes.isEmpty() && config.deniedStats.isEmpty()) return stats;
        var result = new HashMap<String, Map<String, Integer>>();
        stats.forEach((type, group) -> {
            var kept = new HashMap<String, Integer>();
            group.forEach((id, value) -> {
                if (!config.isDenied(type, id)) kept.put(id, value);
            });
            if (!kept.isEmpty()) result.put(type, kept);
        });
        return result;
    }
}
