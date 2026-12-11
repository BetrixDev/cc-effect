package com.cceffect.chat;

import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.function.BiConsumer;
import net.minecraft.server.level.ServerPlayer;

/** Player chat, posted by each loader's chat hook once the message is going out (not cancelled). */
public final class ChatBus {
    private static final Set<BiConsumer<ServerPlayer, String>> LISTENERS = new CopyOnWriteArraySet<>();

    private ChatBus() {
    }

    public static void listen(BiConsumer<ServerPlayer, String> listener) {
        LISTENERS.add(listener);
    }

    public static void unlisten(BiConsumer<ServerPlayer, String> listener) {
        LISTENERS.remove(listener);
    }

    public static void post(ServerPlayer player, String message) {
        for (var listener : LISTENERS) listener.accept(player, message);
    }

    public static void clear() {
        LISTENERS.clear();
    }
}
