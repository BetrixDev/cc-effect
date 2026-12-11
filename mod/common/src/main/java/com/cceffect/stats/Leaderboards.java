package com.cceffect.stats;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/** Sorting, ranking and paging for leaderboards; kept free of game state so it is easy to test. */
public final class Leaderboards {
    public record Row(String name, UUID uuid, long value, boolean online) {
    }

    private static final Comparator<Row> ORDER = Comparator.comparingLong(Row::value).reversed()
        .thenComparing(row -> row.name().toLowerCase(Locale.ROOT));

    private Leaderboards() {
    }

    /** Sorts high to low (ties by name) and ranks them; tied values share a rank (1, 2, 2, 4). */
    public static List<LeaderboardEntry> rank(List<Row> rows) {
        var sorted = new ArrayList<>(rows);
        sorted.sort(ORDER);
        var ranked = new ArrayList<LeaderboardEntry>(sorted.size());
        for (int i = 0; i < sorted.size(); i++) {
            var row = sorted.get(i);
            int rank = i > 0 && sorted.get(i - 1).value() == row.value() ? ranked.get(i - 1).rank() : i + 1;
            ranked.add(new LeaderboardEntry(rank, row.name(), row.uuid(), row.value(), row.online()));
        }
        return ranked;
    }

    /** The Lua table for one page: {@code { entries, total, updatedAt }}. */
    public static Map<String, Object> page(List<LeaderboardEntry> board, int limit, int offset, long updatedAt) {
        int from = Math.min(Math.max(offset, 0), board.size());
        int to = Math.min(from + Math.max(limit, 0), board.size());
        var entries = new ArrayList<Map<String, Object>>(to - from);
        for (var entry : board.subList(from, to)) entries.add(entry.toLua());
        var table = new HashMap<String, Object>();
        table.put("entries", entries);
        table.put("total", board.size());
        table.put("updatedAt", updatedAt);
        return table;
    }
}
