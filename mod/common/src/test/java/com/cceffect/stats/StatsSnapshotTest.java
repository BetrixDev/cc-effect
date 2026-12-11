package com.cceffect.stats;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class StatsSnapshotTest {
    private final UUID steveId = UUID.randomUUID();
    private final StatsSnapshot snapshot = new StatsSnapshot(5L, Map.of(
        steveId, new PlayerStats(steveId, "Steve", true, Map.of("minecraft:custom", Map.of("minecraft:deaths", 3))),
        new UUID(0, 2), new PlayerStats(new UUID(0, 2), "Alex", false, Map.of("minecraft:mined", Map.of("minecraft:stone", 9)))));

    @Test
    void findsPlayersByNameOrUuid() {
        assertEquals("Steve", snapshot.find("steve").orElseThrow().name());
        assertEquals("Steve", snapshot.find(steveId.toString()).orElseThrow().name());
        assertTrue(snapshot.find("Bob").isEmpty());
    }

    @Test
    void leaderboardsOnlyListNonZeroValues() {
        assertEquals(List.of("Steve"), snapshot.leaderboard("minecraft:custom", "minecraft:deaths").stream().map(LeaderboardEntry::name).toList());
        assertEquals(List.of("minecraft:custom", "minecraft:mined"), snapshot.types());
        assertEquals("minecraft:play_time", StatIds.normalise("Play_Time"));
    }
}
