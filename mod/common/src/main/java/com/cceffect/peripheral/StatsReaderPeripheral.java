package com.cceffect.peripheral;

import com.cceffect.CCEffect;
import com.cceffect.content.StatsReaderBlockEntity;
import com.cceffect.stats.Leaderboards;
import com.cceffect.stats.PlayerStats;
import com.cceffect.stats.StatIds;
import com.cceffect.stats.StatsIndex;
import com.cceffect.stats.StatsSnapshot;
import dan200.computercraft.api.lua.LuaException;
import dan200.computercraft.api.lua.LuaFunction;
import dan200.computercraft.api.peripheral.AttachedComputerSet;
import dan200.computercraft.api.peripheral.IComputerAccess;
import dan200.computercraft.api.peripheral.IPeripheral;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.scores.Objective;
import org.jetbrains.annotations.Nullable;

/**
 * The Stats Reader: every player's vanilla statistics, online or not, and leaderboards over them.
 * Stats calls read an immutable server-wide snapshot, so they never wait for the server thread.
 */
public final class StatsReaderPeripheral implements IPeripheral {
    public static final String TYPE = "player_stats";
    public static final String EVENT_UPDATED = "player_stats_updated";

    private static final int DEFAULT_LIMIT = 10;

    private final StatsReaderBlockEntity entity;
    private final AttachedComputerSet computers = new AttachedComputerSet();
    private final Consumer<StatsSnapshot> listener = snapshot ->
        computers.forEach(computer -> computer.queueEvent(EVENT_UPDATED, computer.getAttachmentName(), snapshot.updatedAt()));

    public StatsReaderPeripheral(StatsReaderBlockEntity entity) {
        this.entity = entity;
    }

    @Override
    public String getType() {
        return TYPE;
    }

    @Override
    public void attach(IComputerAccess computer) {
        computers.add(computer);
        StatsIndex.listen(listener);
    }

    @Override
    public void detach(IComputerAccess computer) {
        computers.remove(computer);
        if (!computers.hasComputers()) StatsIndex.unlisten(listener);
    }

    @Override
    public Object getTarget() {
        return entity;
    }

    @Override
    public boolean equals(@Nullable IPeripheral other) {
        return other == this;
    }

    private static PlayerStats player(StatsSnapshot snapshot, String player) throws LuaException {
        return snapshot.find(player).orElseThrow(() -> new LuaException("unknown player: " + player));
    }

    private static String type(String type) throws LuaException {
        var id = StatIds.normalise(type);
        var key = ResourceLocation.tryParse(id);
        if (key == null || !BuiltInRegistries.STAT_TYPE.containsKey(key)) throw new LuaException("unknown stat type: " + type);
        if (CCEffect.config().deniedStatTypes.contains(id)) throw new LuaException("stat type not available: " + type);
        return id;
    }

    /** Every listed player: {@code { {name, uuid, online}, ... }}, sorted by name. */
    @LuaFunction
    public final List<Map<String, Object>> getPlayers() {
        var players = new ArrayList<>(StatsIndex.snapshot().players());
        players.sort(Comparator.comparing(p -> p.name().toLowerCase(Locale.ROOT)));
        var result = new ArrayList<Map<String, Object>>(players.size());
        for (var player : players) {
            var table = new HashMap<String, Object>();
            table.put("name", player.name());
            table.put("uuid", player.uuid().toString());
            table.put("online", player.online());
            result.add(table);
        }
        return result;
    }

    /** All of one player's non-zero stats: {@code { ["minecraft:custom"] = { ["minecraft:deaths"] = 3 } }}. */
    @LuaFunction
    public final Map<String, Map<String, Integer>> getStats(String player) throws LuaException {
        return player(StatsIndex.snapshot(), player).stats();
    }

    /** One stat for one player; 0 if they never did it. */
    @LuaFunction
    public final int getStat(String player, String type, String id) throws LuaException {
        return player(StatsIndex.snapshot(), player).get(type(type), StatIds.normalise(id));
    }

    /** Stat types at least one listed player has a value for. */
    @LuaFunction
    public final List<String> getStatTypes() {
        return StatsIndex.snapshot().types();
    }

    /** Stat ids of {@code type} at least one listed player has a value for. */
    @LuaFunction
    public final List<String> getStatIds(String type) throws LuaException {
        return StatsIndex.snapshot().ids(type(type));
    }

    /** Players with a non-zero value, high to low: {@code { entries = { {rank, name, uuid, value, online} }, total, updatedAt }}. */
    @LuaFunction
    public final Map<String, Object> getLeaderboard(String type, String id, Optional<Integer> limit, Optional<Integer> offset) throws LuaException {
        var snapshot = StatsIndex.snapshot();
        var board = snapshot.leaderboard(type(type), StatIds.normalise(id));
        return Leaderboards.page(board, limit.orElse(DEFAULT_LIMIT), offset.orElse(0), snapshot.updatedAt());
    }

    /** When the stats were last read, in milliseconds since the epoch (0 before the first read). */
    @LuaFunction
    public final long getUpdatedAt() {
        return StatsIndex.snapshot().updatedAt();
    }

    private MinecraftServer server() throws LuaException {
        var level = entity.getLevel();
        var server = level == null ? null : level.getServer();
        if (server == null) throw new LuaException("not on a server");
        return server;
    }

    /** The scoreboard's objectives: {@code { {name, displayName}, ... }}. */
    @LuaFunction(mainThread = true)
    public final List<Map<String, Object>> getObjectives() throws LuaException {
        var result = new ArrayList<Map<String, Object>>();
        for (Objective objective : server().getScoreboard().getObjectives()) {
            var table = new HashMap<String, Object>();
            table.put("name", objective.getName());
            table.put("displayName", objective.getDisplayName().getString());
            result.add(table);
        }
        result.sort(Comparator.comparing(t -> (String) t.get("name")));
        return result;
    }

    /** One scoreboard objective as a leaderboard, same shape as {@link #getLeaderboard}. */
    @LuaFunction(mainThread = true)
    public final Map<String, Object> getScoreLeaderboard(String objective, Optional<Integer> limit, Optional<Integer> offset) throws LuaException {
        var server = server();
        var scoreboard = server.getScoreboard();
        var found = scoreboard.getObjective(objective);
        if (found == null) throw new LuaException("unknown objective: " + objective);
        var snapshot = StatsIndex.snapshot();
        var config = CCEffect.config();
        var rows = new ArrayList<Leaderboards.Row>();
        for (var score : scoreboard.listPlayerScores(found)) {
            var name = score.owner();
            var known = snapshot.find(name);
            var uuid = known.map(PlayerStats::uuid).orElse(null);
            if (uuid != null && config.isHidden(uuid, name)) continue;
            if (uuid == null && config.hiddenPlayers.stream().anyMatch(name::equalsIgnoreCase)) continue;
            rows.add(new Leaderboards.Row(name, uuid, score.value(), server.getPlayerList().getPlayerByName(name) != null));
        }
        return Leaderboards.page(Leaderboards.rank(rows), limit.orElse(DEFAULT_LIMIT), offset.orElse(0), System.currentTimeMillis());
    }
}
