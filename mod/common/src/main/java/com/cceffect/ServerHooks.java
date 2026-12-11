package com.cceffect;

import com.cceffect.chat.ChatBus;
import com.cceffect.stats.StatsIndex;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

/** The server events both loaders forward, under one set of names. */
public final class ServerHooks {
    private ServerHooks() {
    }

    public static void started(MinecraftServer server) {
        StatsIndex.started(server);
    }

    public static void stopped(MinecraftServer server) {
        StatsIndex.stopped();
        ChatBus.clear();
    }

    public static void tick(MinecraftServer server) {
        StatsIndex.tick(server);
    }

    public static void loggedOut(ServerPlayer player) {
        StatsIndex.refreshSoon();
    }

    public static void chat(ServerPlayer player, String message) {
        ChatBus.post(player, message);
    }
}
