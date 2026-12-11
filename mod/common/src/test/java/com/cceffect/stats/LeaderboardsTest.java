package com.cceffect.stats;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class LeaderboardsTest {
    private static Leaderboards.Row row(String name, long value) {
        return new Leaderboards.Row(name, UUID.nameUUIDFromBytes(name.getBytes()), value, false);
    }

    @Test
    void ranksHighToLowAndTiesShareARank() {
        var ranked = Leaderboards.rank(List.of(row("steve", 3), row("Herobrine", 9), row("Alex", 3), row("Zed", 1)));
        assertEquals(List.of("Herobrine", "Alex", "steve", "Zed"), ranked.stream().map(LeaderboardEntry::name).toList());
        assertEquals(List.of(1, 2, 2, 4), ranked.stream().map(LeaderboardEntry::rank).toList());
    }

    @Test
    void pagesClampToTheBoard() {
        var ranked = Leaderboards.rank(List.of(row("a", 3), row("b", 2), row("c", 1)));
        var page = Leaderboards.page(ranked, 2, 1, 42L);
        assertEquals(3, page.get("total"));
        assertEquals(42L, page.get("updatedAt"));
        @SuppressWarnings("unchecked") var entries = (List<Map<String, Object>>) page.get("entries");
        assertEquals(List.of("b", "c"), entries.stream().map(e -> e.get("name")).toList());
        @SuppressWarnings("unchecked") var empty = (List<Map<String, Object>>) Leaderboards.page(ranked, 5, 10, 0L).get("entries");
        assertEquals(0, empty.size());
    }
}
