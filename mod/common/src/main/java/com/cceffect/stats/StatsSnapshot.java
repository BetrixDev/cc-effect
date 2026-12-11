package com.cceffect.stats;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Every listed player's stats at one moment. Immutable apart from the leaderboard memo, so the Stats
 * Reader can answer from the computer thread without touching the server.
 */
public final class StatsSnapshot {
    public static final StatsSnapshot EMPTY = new StatsSnapshot(0L, Map.of());

    private final long updatedAt;
    private final Map<UUID, PlayerStats> players;
    private final Map<String, List<LeaderboardEntry>> boards = new ConcurrentHashMap<>();

    public StatsSnapshot(long updatedAt, Map<UUID, PlayerStats> players) {
        this.updatedAt = updatedAt;
        this.players = Map.copyOf(players);
    }

    public long updatedAt() {
        return updatedAt;
    }

    public Collection<PlayerStats> players() {
        return players.values();
    }

    /** By UUID, or by name ignoring case. */
    public Optional<PlayerStats> find(String player) {
        try {
            var byId = players.get(UUID.fromString(player));
            if (byId != null) return Optional.of(byId);
        } catch (IllegalArgumentException ignored) {
            // Not a UUID: look it up by name.
        }
        var lower = player.toLowerCase(Locale.ROOT);
        return players.values().stream().filter(p -> p.name().toLowerCase(Locale.ROOT).equals(lower)).findFirst();
    }

    public List<String> types() {
        var types = new TreeSet<String>();
        for (var player : players.values()) types.addAll(player.stats().keySet());
        return new ArrayList<>(types);
    }

    public List<String> ids(String type) {
        var ids = new TreeSet<String>();
        for (var player : players.values()) {
            var group = player.stats().get(type);
            if (group != null) ids.addAll(group.keySet());
        }
        return new ArrayList<>(ids);
    }

    public List<LeaderboardEntry> leaderboard(String type, String id) {
        return boards.computeIfAbsent(type + "/" + id, key -> {
            var rows = new ArrayList<Leaderboards.Row>();
            for (var player : players.values()) {
                int value = player.get(type, id);
                if (value > 0) rows.add(new Leaderboards.Row(player.name(), player.uuid(), value, player.online()));
            }
            return List.copyOf(Leaderboards.rank(rows));
        });
    }
}
