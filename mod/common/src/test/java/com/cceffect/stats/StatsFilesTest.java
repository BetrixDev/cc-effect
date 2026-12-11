package com.cceffect.stats;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class StatsFilesTest {
    @Test
    void parsesVanillaStatsAndDropsZeroes() {
        var stats = StatsFiles.parse("""
            {"stats": {"minecraft:custom": {"minecraft:play_time": 1200, "minecraft:jump": 0},
                       "minecraft:mined": {"minecraft:stone": 5}}, "DataVersion": 3955}
            """);
        assertEquals(Map.of("minecraft:custom", Map.of("minecraft:play_time", 1200), "minecraft:mined", Map.of("minecraft:stone", 5)), stats);
    }

    @Test
    void ignoresFilesWithoutStats() {
        assertNull(StatsFiles.parse("{\"stat.walkOneCm\": 3}"));
        assertNull(StatsFiles.parse("[]"));
    }

    @Test
    void readsADirectorySkippingOnlinePlayersAndJunk(@TempDir Path dir) throws Exception {
        var alex = UUID.randomUUID();
        var steve = UUID.randomUUID();
        Files.writeString(dir.resolve(alex + ".json"), "{\"stats\": {\"minecraft:custom\": {\"minecraft:deaths\": 2}}}");
        Files.writeString(dir.resolve(steve + ".json"), "{\"stats\": {\"minecraft:custom\": {\"minecraft:deaths\": 7}}}");
        Files.writeString(dir.resolve("notes.json"), "{}");
        Files.writeString(dir.resolve(UUID.randomUUID() + ".json"), "not json");
        var read = StatsFiles.read(dir, Set.of(steve));
        assertEquals(Set.of(alex), read.keySet());
        assertEquals(2, read.get(alex).get("minecraft:custom").get("minecraft:deaths"));
    }
}
