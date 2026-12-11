package com.cceffect.peripheral;

import com.cceffect.CCEffect;
import com.cceffect.chat.ChatBus;
import com.cceffect.claims.ClaimInfo;
import com.cceffect.claims.ClaimProviders;
import com.cceffect.content.ClaimLinkBlockEntity;
import com.cceffect.stats.PlayerStats;
import com.cceffect.stats.StatsIndex;
import com.mojang.authlib.GameProfile;
import dan200.computercraft.api.lua.LuaException;
import dan200.computercraft.api.lua.LuaFunction;
import dan200.computercraft.api.peripheral.AttachedComputerSet;
import dan200.computercraft.api.peripheral.IComputerAccess;
import dan200.computercraft.api.peripheral.IPeripheral;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BiConsumer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import org.jetbrains.annotations.Nullable;

/**
 * The Claim Link: which claim (and team) the block stands in, and chat from only the players that
 * claim trusts. The claim is looked up again on every call and every message, never remembered.
 */
public final class ClaimLinkPeripheral implements IPeripheral {
    public static final String TYPE = "claim_link";
    public static final String EVENT_CHAT = "claim_chat";
    public static final String EVENT_CHANGED = "claim_changed";

    private final ClaimLinkBlockEntity entity;
    private final AttachedComputerSet computers = new AttachedComputerSet();
    private final BiConsumer<ServerPlayer, String> chat = this::onChat;
    private @Nullable UUID lastTeam;
    private boolean checked;

    public ClaimLinkPeripheral(ClaimLinkBlockEntity entity) {
        this.entity = entity;
    }

    @Override
    public String getType() {
        return TYPE;
    }

    @Override
    public void attach(IComputerAccess computer) {
        computers.add(computer);
        ChatBus.listen(chat);
    }

    @Override
    public void detach(IComputerAccess computer) {
        computers.remove(computer);
        if (!computers.hasComputers()) ChatBus.unlisten(chat);
    }

    public void close() {
        ChatBus.unlisten(chat);
    }

    @Override
    public Object getTarget() {
        return entity;
    }

    @Override
    public boolean equals(@Nullable IPeripheral other) {
        return other == this;
    }

    private @Nullable ServerLevel level() {
        return entity.getLevel() instanceof ServerLevel level && !entity.isRemoved() ? level : null;
    }

    private Optional<ClaimInfo> claim() {
        var level = level();
        return level == null ? Optional.empty() : ClaimProviders.get().claimAt(level, entity.getBlockPos());
    }

    private void onChat(ServerPlayer player, String message) {
        var level = level();
        if (level == null || !computers.hasComputers()) return;
        var trusted = ClaimProviders.get().isTrusted(level, entity.getBlockPos(), player.getUUID(), CCEffect.config().chatIncludesAllies);
        if (!trusted) return;
        var name = player.getGameProfile().getName();
        var uuid = player.getUUID().toString();
        computers.forEach(computer -> computer.queueEvent(EVENT_CHAT, computer.getAttachmentName(), name, uuid, message));
    }

    /** Called every second by the block entity: queues {@code claim_changed} when the owning team changes. */
    public void checkClaim() {
        if (!computers.hasComputers()) {
            checked = false;
            return;
        }
        var team = claim().map(ClaimInfo::teamId).orElse(null);
        if (checked && Objects.equals(team, lastTeam)) return;
        boolean notify = checked;
        checked = true;
        lastTeam = team;
        if (notify) computers.forEach(computer -> computer.queueEvent(EVENT_CHANGED, computer.getAttachmentName(), team != null));
    }

    private String nameOf(UUID uuid) {
        var level = level();
        var cache = level == null ? null : level.getServer().getProfileCache();
        return cache == null ? uuid.toString() : cache.get(uuid).map(GameProfile::getName).orElse(uuid.toString());
    }

    /**
     * A UUID, an online player's name, or the name of anyone with stats on this server. Never asks
     * Mojang: an unknown name is an error rather than a blocking web lookup on the server thread.
     */
    private Optional<UUID> resolve(String player) {
        try {
            return Optional.of(UUID.fromString(player));
        } catch (IllegalArgumentException ignored) {
            // A name: try online players, then everyone the Stats Reader knows.
        }
        var level = level();
        if (level == null) return Optional.empty();
        var online = level.getServer().getPlayerList().getPlayerByName(player);
        if (online != null) return Optional.of(online.getUUID());
        return StatsIndex.snapshot().find(player).map(PlayerStats::uuid);
    }

    /** The claims mod in use: {@code ftbchunks}, or {@code none}. */
    @LuaFunction
    public final String getProvider() {
        return ClaimProviders.get().id();
    }

    /** {@code { claimed = false }}, or {@code { claimed = true, team = {id, name, color, party}, forceLoaded }}. */
    @LuaFunction(mainThread = true)
    public final Map<String, Object> getClaim() {
        var table = new HashMap<String, Object>();
        var claim = claim();
        table.put("claimed", claim.isPresent());
        claim.ifPresent(info -> {
            var team = new HashMap<String, Object>();
            team.put("id", info.teamId().toString());
            team.put("name", info.teamName());
            team.put("color", info.color());
            team.put("party", info.party());
            table.put("team", team);
            table.put("forceLoaded", info.forceLoaded());
        });
        return table;
    }

    /** The claim team's members and allies: {@code { {name, uuid, rank, online}, ... }}; empty when unclaimed. */
    @LuaFunction(mainThread = true)
    public final List<Map<String, Object>> getMembers() {
        var level = level();
        if (level == null) return List.of();
        var result = new ArrayList<Map<String, Object>>();
        for (var member : ClaimProviders.get().members(level, entity.getBlockPos())) {
            var table = new HashMap<String, Object>();
            table.put("name", nameOf(member.uuid()));
            table.put("uuid", member.uuid().toString());
            table.put("rank", member.rank());
            table.put("online", level.getServer().getPlayerList().getPlayer(member.uuid()) != null);
            result.add(table);
        }
        return result;
    }

    /** Whether the claim trusts {@code player} (name or UUID): a team member, or an ally if the server allows. */
    @LuaFunction(mainThread = true)
    public final boolean isTrusted(String player) throws LuaException {
        var level = level();
        if (level == null) return false;
        var uuid = resolve(player).orElseThrow(() -> new LuaException("unknown player: " + player));
        return ClaimProviders.get().isTrusted(level, entity.getBlockPos(), uuid, CCEffect.config().chatIncludesAllies);
    }
}
