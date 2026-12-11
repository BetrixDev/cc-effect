package com.cceffect.stats;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

public record LeaderboardEntry(int rank, String name, UUID uuid, long value, boolean online) {
    public Map<String, Object> toLua() {
        var table = new HashMap<String, Object>();
        table.put("rank", rank);
        table.put("name", name);
        table.put("uuid", uuid == null ? "" : uuid.toString());
        table.put("value", value);
        table.put("online", online);
        return table;
    }
}
