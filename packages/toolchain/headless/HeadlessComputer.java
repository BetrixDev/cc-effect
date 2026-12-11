import dan200.computercraft.api.filesystem.Mount;
import dan200.computercraft.api.filesystem.WritableMount;
import dan200.computercraft.api.lua.IArguments;
import dan200.computercraft.api.lua.LuaException;
import dan200.computercraft.api.lua.LuaFunction;
import dan200.computercraft.api.lua.LuaTable;
import dan200.computercraft.api.lua.MethodResult;
import dan200.computercraft.api.peripheral.IComputerAccess;
import dan200.computercraft.api.peripheral.IPeripheral;
import dan200.computercraft.core.ComputerContext;
import dan200.computercraft.core.apis.TermMethods;
import dan200.computercraft.core.apis.http.NettyHttp;
import dan200.computercraft.core.computer.Computer;
import dan200.computercraft.core.computer.ComputerEnvironment;
import dan200.computercraft.core.computer.ComputerSide;
import dan200.computercraft.core.computer.GlobalEnvironment;
import dan200.computercraft.core.computer.mainthread.MainThread;
import dan200.computercraft.core.filesystem.JarMount;
import dan200.computercraft.core.filesystem.WritableFileMount;
import dan200.computercraft.core.metrics.MetricsObserver;
import dan200.computercraft.core.terminal.Terminal;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Runs a Lua program on a real CC: Tweaked computer without Minecraft: CC's own core library, BIOS,
 * ROM and CraftOS shell on Cobalt, with CC's yield timeout and a 1 MB disk. The program runs through
 * the shell from {@code startup.lua}, and the computer shuts down when it returns.
 *
 * <p>Options: {@code --core <jar> --program <lua> [--seconds 10] [--tick-ms 50] [--events <file>]
 * [--monitor | --peripherals [more|ap|automata|brain|brain-rs|create|create-logistics]] [--monitor-size <w>x<h>] [--files <dir>] [--detach <side>@<ms>,...] [--http [game]] [--ready <text>] [--until <text>]}. Game ticks are driven every {@code tick-ms} of real time (50 in game), so a smaller
 * value runs timers faster; the yield timeout stays in real time. Each line of the events file is
 * {@code <ms>\t<name>[\t<s:text|n:number|b:boolean>]...}, queued at that many ms of game time.
 * {@code --monitor} attaches an advanced 39x12 monitor on top; {@code --peripherals} attaches it plus
 * fakes on the other sides: a chest (left), a loopback modem (right), a speaker (back), a redstone
 * relay (bottom) and a disk drive (front); {@code --peripherals more} attaches a printer (left), a
 * command block (right), a neighbouring computer (back), a fluid tank (bottom) and an energy cell
 * (front) instead; {@code --peripherals ap} attaches Advanced Peripherals fakes: a chat box (left), a player
 * detector (right), an environment detector (back), a geo scanner (bottom) and an ME bridge (front);
 * {@code --peripherals brain} attaches what Storage Brain uses: a chat box (left), a barrel to dump
 * into (right), a player detector (back) and a stateful storage network behind an ME bridge (front),
 * or with {@code brain-rs} an RS bridge. {@code --peripherals create} attaches Create fakes in
 * place of the monitor too: a speedometer (left), a stressometer (right), a speed controller (back),
 * a sequenced gearshift (bottom), a train station (front) and a train signal (top);
 * {@code create-logistics} a display link (left), a stock ticker (right), a packager (back), a
 * redstone requester (bottom), a tweaked controller (front) and a nixie tube (top). {@code --monitor-size} sets the monitor's size at text
 * scale 1 (39x12 by default). {@code --files} copies a directory's files onto the computer before
 * it starts. {@code --detach} removes the peripheral on a side at that
 * many ms of game time (counted like events). Main-thread methods run on a main thread ticked with
 * the game, as in Minecraft. {@code --http} enables the HTTP and
 * websocket APIs, allowed to reach the local network; {@code --http game} uses the game's default
 * rules instead (public addresses only). With {@code --ready}, event times count from the tick the
 * text first shows on the screen or monitor (so a program that is slow to start misses none);
 * {@code --until} ends the run ({@code done}) once its text shows, or a fake prints it (a chat box's
 * messages).
 *
 * <p>Prints the screen as it was just before shutdown (and the monitor's), the computer's
 * {@code trace.txt} if the program wrote one, then {@code [headless] <how it ended> after <ms>}.
 */
public final class HeadlessComputer {
    private static final String STARTUP = """
        local ok = shell.run("program")
        print(ok and "[headless] program returned" or "[headless] program failed")
        sleep(0.2)
        os.shutdown()
        """;

    private record ScheduledEvent(long at, String name, Object[] args) {}

    /**
     * An advanced monitor: the terminal API plus text scale, over its own terminal. A change of size
     * queues {@code monitor_resize}, as in game.
     */
    public static final class Monitor extends TermMethods implements IPeripheral {
        private final int baseWidth;
        private final int baseHeight;
        private final Terminal terminal;
        private final List<IComputerAccess> computers = new CopyOnWriteArrayList<>();
        private double scale = 1;

        Monitor(int baseWidth, int baseHeight) {
            this.baseWidth = baseWidth;
            this.baseHeight = baseHeight;
            this.terminal = new Terminal(baseWidth, baseHeight, true);
        }

        @Override public Terminal getTerminal() { return terminal; }
        @Override public String getType() { return "monitor"; }
        @Override public boolean equals(IPeripheral other) { return other == this; }
        @Override public void attach(IComputerAccess computer) { computers.add(computer); }
        @Override public void detach(IComputerAccess computer) { computers.remove(computer); }

        @LuaFunction
        public void setTextScale(double scale) {
            this.scale = scale;
            var width = (int) Math.max(1, Math.round(baseWidth / scale));
            var height = (int) Math.max(1, Math.round(baseHeight / scale));
            if (width == terminal.getWidth() && height == terminal.getHeight()) return;
            terminal.resize(width, height);
            for (var computer : computers) computer.queueEvent("monitor_resize", computer.getAttachmentName());
        }

        @LuaFunction
        public double getTextScale() { return scale; }
    }

    private static final List<String> said = new CopyOnWriteArrayList<>();

    /** Prints a line of a fake's output, which {@code --until} can wait for too. */
    static void say(String line) {
        said.add(line);
        System.out.println(line);
    }

    /** A peripheral that remembers the computers it is attached to, to queue events on them. */
    public abstract static class Fake implements IPeripheral {
        protected final List<IComputerAccess> computers = new CopyOnWriteArrayList<>();

        @Override public void attach(IComputerAccess computer) { computers.add(computer); }
        @Override public void detach(IComputerAccess computer) { computers.remove(computer); }
        @Override public boolean equals(IPeripheral other) { return other == this; }

        protected void queueOwn(String event, Object... args) {
            for (var computer : computers) {
                var full = new Object[args.length + 1];
                full[0] = computer.getAttachmentName();
                System.arraycopy(args, 0, full, 1, args.length);
                computer.queueEvent(event, full);
            }
        }

        /** Called on the main thread, once per game tick, before the computer's tick. */
        synchronized void tick(long gameMs) {}
    }

    /**
     * CC: Effect Peripherals' Stats Reader ({@code player_stats}): Steve (online), Alex and Herobrine
     * (offline) with fixed stats, and a {@code kills} scoreboard objective.
     */
    public static final class StatsReader extends Fake {
        private static final String STEVE = "00000000-0000-0000-0000-000000000001";
        private static final String ALEX = "00000000-0000-0000-0000-000000000002";
        private static final String HEROBRINE = "00000000-0000-0000-0000-000000000003";
        private static final long UPDATED_AT = 1_765_000_000_000L;
        private final Map<String, Map<String, Map<String, Integer>>> stats = new LinkedHashMap<>();

        StatsReader() {
            stats.put(STEVE, Map.of(
                "minecraft:custom", Map.of("minecraft:play_time", 72_000, "minecraft:deaths", 3, "minecraft:walk_one_cm", 512_345),
                "minecraft:mined", Map.of("minecraft:diamond_ore", 12)));
            stats.put(ALEX, Map.of(
                "minecraft:custom", Map.of("minecraft:play_time", 144_000, "minecraft:deaths", 3),
                "minecraft:mined", Map.of("minecraft:diamond_ore", 30, "minecraft:deepslate_diamond_ore", 4)));
            stats.put(HEROBRINE, Map.of("minecraft:custom", Map.of("minecraft:deaths", 9)));
        }

        @Override public String getType() { return "player_stats"; }

        private static String nameOf(String uuid) { return uuid.equals(STEVE) ? "Steve" : uuid.equals(ALEX) ? "Alex" : "Herobrine"; }

        private static String id(String id) { return id.indexOf(':') < 0 ? "minecraft:" + id : id; }

        private String player(String player) throws LuaException {
            for (var uuid : stats.keySet()) if (uuid.equals(player) || nameOf(uuid).equalsIgnoreCase(player)) return uuid;
            throw new LuaException("unknown player: " + player);
        }

        private static String type(String type) throws LuaException {
            var id = id(type);
            if (!Set.of("minecraft:custom", "minecraft:mined", "minecraft:crafted", "minecraft:used", "minecraft:broken",
                "minecraft:picked_up", "minecraft:dropped", "minecraft:killed", "minecraft:killed_by").contains(id)) {
                throw new LuaException("unknown stat type: " + type);
            }
            return id;
        }

        private static Map<String, Object> page(List<Object[]> rows, Optional<Integer> limit, Optional<Integer> offset, long updatedAt) {
            rows.sort((a, b) -> ((Long) b[1]).compareTo((Long) a[1]) != 0 ? ((Long) b[1]).compareTo((Long) a[1]) : ((String) a[0]).compareToIgnoreCase((String) b[0]));
            var entries = new ArrayList<Map<String, Object>>();
            int from = Math.min(offset.orElse(0), rows.size());
            int to = Math.min(from + limit.orElse(10), rows.size());
            int rank = 0;
            for (int i = 0; i < rows.size(); i++) {
                if (i == 0 || !rows.get(i)[1].equals(rows.get(i - 1)[1])) rank = i + 1;
                if (i < from || i >= to) continue;
                var row = rows.get(i);
                entries.add(Map.of("rank", rank, "name", row[0], "uuid", row[2], "value", row[1], "online", row[3]));
            }
            return Map.of("entries", entries, "total", rows.size(), "updatedAt", updatedAt);
        }

        @LuaFunction public List<Map<String, Object>> getPlayers() {
            var result = new ArrayList<Map<String, Object>>();
            for (var uuid : List.of(ALEX, HEROBRINE, STEVE)) result.add(Map.of("name", nameOf(uuid), "uuid", uuid, "online", uuid.equals(STEVE)));
            return result;
        }

        @LuaFunction public Map<String, Map<String, Integer>> getStats(String player) throws LuaException { return stats.get(player(player)); }

        @LuaFunction public int getStat(String player, String type, String id) throws LuaException {
            return stats.get(player(player)).getOrDefault(type(type), Map.of()).getOrDefault(id(id), 0);
        }

        @LuaFunction public List<String> getStatTypes() { return List.of("minecraft:custom", "minecraft:mined"); }

        @LuaFunction public List<String> getStatIds(String type) throws LuaException {
            var ids = new TreeSet<String>();
            for (var player : stats.values()) ids.addAll(player.getOrDefault(type(type), Map.of()).keySet());
            return new ArrayList<>(ids);
        }

        @LuaFunction public Map<String, Object> getLeaderboard(String type, String id, Optional<Integer> limit, Optional<Integer> offset) throws LuaException {
            var t = type(type);
            var rows = new ArrayList<Object[]>();
            stats.forEach((uuid, player) -> {
                long value = player.getOrDefault(t, Map.of()).getOrDefault(id(id), 0);
                if (value > 0) rows.add(new Object[] { nameOf(uuid), value, uuid, uuid.equals(STEVE) });
            });
            return page(rows, limit, offset, UPDATED_AT);
        }

        @LuaFunction public long getUpdatedAt() { return UPDATED_AT; }

        @LuaFunction(mainThread = true) public List<Map<String, Object>> getObjectives() {
            return List.of(Map.of("name", "kills", "displayName", "Kills"));
        }

        @LuaFunction(mainThread = true) public Map<String, Object> getScoreLeaderboard(String objective, Optional<Integer> limit, Optional<Integer> offset) throws LuaException {
            if (!objective.equals("kills")) throw new LuaException("unknown objective: " + objective);
            var rows = new ArrayList<Object[]>();
            rows.add(new Object[] { "Steve", 5L, STEVE, true });
            rows.add(new Object[] { "Alex", 7L, ALEX, false });
            rows.add(new Object[] { "#global", 0L, "", false });
            return page(rows, limit, offset, UPDATED_AT);
        }
    }

    /**
     * CC: Effect Peripherals' Claim Link ({@code claim_link}) in a chunk claimed by Steve's party
     * team: Steve owns it, Alex is an ally, Herobrine is a stranger.
     */
    public static final class ClaimLink extends Fake {
        @Override public String getType() { return "claim_link"; }

        @LuaFunction public String getProvider() { return "ftbchunks"; }

        @LuaFunction(mainThread = true) public Map<String, Object> getClaim() {
            return Map.of("claimed", true, "forceLoaded", false,
                "team", Map.of("id", "11111111-2222-3333-4444-555555555555", "name", "Steve's Base", "color", 0x55FF55, "party", true));
        }

        @LuaFunction(mainThread = true) public List<Map<String, Object>> getMembers() {
            return List.of(
                Map.of("name", "Steve", "uuid", "00000000-0000-0000-0000-000000000001", "rank", "owner", "online", true),
                Map.of("name", "Alex", "uuid", "00000000-0000-0000-0000-000000000002", "rank", "ally", "online", false));
        }

        @LuaFunction(mainThread = true) public boolean isTrusted(String player) throws LuaException {
            if (player.equalsIgnoreCase("Steve") || player.equalsIgnoreCase("Alex")) return true;
            if (player.equalsIgnoreCase("Herobrine")) return false;
            throw new LuaException("unknown player: " + player);
        }
    }

    /**
     * A 27-slot chest ({@code minecraft:chest}, also {@code inventory}) whose methods run on the main
     * thread, like a generic inventory in game. Holds cobblestone, a pickaxe and logs.
     */
    public static final class Chest extends Fake {
        private static final int SIZE = 27;
        private final Map<Integer, Object[]> slots = new TreeMap<>();

        Chest() {
            slots.put(1, new Object[] { "minecraft:cobblestone", 64 });
            slots.put(5, new Object[] { "minecraft:diamond_pickaxe", 1 });
            slots.put(6, new Object[] { "minecraft:oak_log", 12 });
        }

        @Override public String getType() { return "minecraft:chest"; }
        @Override public Set<String> getAdditionalTypes() { return Set.of("inventory"); }

        private static void checkSlot(int slot) throws LuaException {
            if (slot < 1 || slot > SIZE) throw new LuaException("Slot out of range (expected between 1 and " + SIZE + ")");
        }

        @LuaFunction(mainThread = true)
        public synchronized int size() { return SIZE; }

        @LuaFunction(mainThread = true)
        public synchronized Map<Integer, Map<String, Object>> list() {
            var result = new LinkedHashMap<Integer, Map<String, Object>>();
            slots.forEach((slot, stack) -> result.put(slot, Map.of("name", stack[0], "count", stack[1])));
            return result;
        }

        @LuaFunction(mainThread = true)
        public synchronized Map<String, Object> getItemDetail(int slot) throws LuaException {
            checkSlot(slot);
            var stack = slots.get(slot);
            if (stack == null) return null;
            var name = (String) stack[0];
            var detail = new LinkedHashMap<String, Object>();
            detail.put("name", name);
            detail.put("count", stack[1]);
            detail.put("displayName", name.substring(name.indexOf(':') + 1).replace('_', ' '));
            detail.put("maxCount", name.endsWith("pickaxe") ? 1 : 64);
            detail.put("tags", name.endsWith("log") ? Map.of("minecraft:logs", true) : Map.of());
            if (name.endsWith("pickaxe")) {
                detail.put("damage", 10);
                detail.put("maxDamage", 1561);
                detail.put("durability", 1 - 10 / 1561.0);
            }
            return detail;
        }

        @LuaFunction(mainThread = true)
        public synchronized int getItemLimit(int slot) throws LuaException {
            checkSlot(slot);
            return 64;
        }

        @LuaFunction(mainThread = true)
        public int pushItems(IComputerAccess computer, String toName, int fromSlot, Optional<Integer> limit, Optional<Integer> toSlot) throws LuaException {
            return move(this, target(computer, toName), fromSlot, limit.orElse(64), toSlot);
        }

        @LuaFunction(mainThread = true)
        public int pullItems(IComputerAccess computer, String fromName, int fromSlot, Optional<Integer> limit, Optional<Integer> toSlot) throws LuaException {
            return move(target(computer, fromName), this, fromSlot, limit.orElse(64), toSlot);
        }

        private static Chest target(IComputerAccess computer, String name) throws LuaException {
            var found = computer.getAvailablePeripheral(name);
            if (found == null) throw new LuaException("Target '" + name + "' does not exist");
            if (!(found instanceof Chest chest)) throw new LuaException("Target '" + name + "' is not an inventory");
            return chest;
        }

        private static int move(Chest from, Chest to, int fromSlot, int limit, Optional<Integer> toSlot) throws LuaException {
            synchronized (HeadlessComputer.class) {
                checkSlot(fromSlot);
                var stack = from.slots.get(fromSlot);
                if (stack == null || limit <= 0) return 0;
                var slot = toSlot.orElse(-1);
                if (slot == -1) {
                    for (var i = 1; i <= SIZE && slot == -1; i++) {
                        var there = to.slots.get(i);
                        if (there != null && there[0].equals(stack[0]) && (int) there[1] < 64) slot = i;
                    }
                    for (var i = 1; i <= SIZE && slot == -1; i++) if (to.slots.get(i) == null) slot = i;
                    if (slot == -1) return 0;
                }
                checkSlot(slot);
                var there = to.slots.get(slot);
                if (there != null && !there[0].equals(stack[0])) return 0;
                var moved = Math.min(Math.min(limit, (int) stack[1]), 64 - (there == null ? 0 : (int) there[1]));
                if (moved <= 0) return 0;
                to.slots.put(slot, new Object[] { stack[0], (there == null ? 0 : (int) there[1]) + moved });
                var left = (int) stack[1] - moved;
                if (left == 0) from.slots.remove(fromSlot); else from.slots.put(fromSlot, new Object[] { stack[0], left });
                return moved;
            }
        }
    }

    /** A wireless modem that hears its own transmissions: {@code transmit} on an open channel queues {@code modem_message}. */
    public static final class Modem extends Fake {
        private final Set<Integer> open = new java.util.HashSet<>();

        @Override public String getType() { return "modem"; }

        private static int channel(int channel) throws LuaException {
            if (channel < 0 || channel > 65535) throw new LuaException("Expected number in range 0-65535");
            return channel;
        }

        @LuaFunction
        public synchronized void open(int channel) throws LuaException {
            channel(channel);
            if (!open.contains(channel) && open.size() >= 128) throw new LuaException("Too many open channels");
            open.add(channel);
        }

        @LuaFunction public synchronized boolean isOpen(int channel) throws LuaException { return open.contains(channel(channel)); }
        @LuaFunction public synchronized void close(int channel) throws LuaException { open.remove(channel(channel)); }
        @LuaFunction public synchronized void closeAll() { open.clear(); }
        @LuaFunction public boolean isWireless() { return true; }

        @LuaFunction
        public synchronized void transmit(IArguments args) throws LuaException {
            var channel = channel(args.getInt(0));
            var replyChannel = channel(args.getInt(1));
            var payload = args.get(2);
            if (open.contains(channel)) queueOwn("modem_message", channel, replyChannel, payload, 0);
        }
    }

    /**
     * A speaker: at most 8 notes and one sound a tick, and an audio buffer that takes one call at a
     * time, emptying (with {@code speaker_audio_empty}) once its samples' play time has passed.
     */
    public static final class Speaker extends Fake {
        private static final Set<String> INSTRUMENTS = Set.of("harp", "basedrum", "snare", "hat", "bass", "flute", "bell",
            "guitar", "chime", "xylophone", "iron_xylophone", "cow_bell", "didgeridoo", "bit", "banjo", "pling");
        private int notes;
        private boolean sound;
        private long now;
        private long bufferedUntil = -1;

        @Override public String getType() { return "speaker"; }

        @Override
        synchronized void tick(long gameMs) {
            now = gameMs;
            notes = 0;
            sound = false;
            if (bufferedUntil >= 0 && bufferedUntil <= now) {
                bufferedUntil = -1;
                queueOwn("speaker_audio_empty");
            }
        }

        @LuaFunction
        public synchronized boolean playNote(String instrument, Optional<Double> volume, Optional<Double> pitch) throws LuaException {
            if (!INSTRUMENTS.contains(instrument)) throw new LuaException("Invalid instrument, \"" + instrument + "\"!");
            if (notes >= 8) return false;
            notes++;
            return true;
        }

        @LuaFunction
        public synchronized boolean playSound(String name, Optional<Double> volume, Optional<Double> pitch) {
            if (sound) return false;
            sound = true;
            return true;
        }

        @LuaFunction(unsafe = true)
        public synchronized boolean playAudio(LuaTable<?, ?> audio, Optional<Double> volume) throws LuaException {
            var length = audio.length();
            if (length == 0 || length > 128 * 1024) throw new LuaException("Too many samples");
            if (bufferedUntil >= 0) return false;
            bufferedUntil = now + Math.max(50, length * 1000L / 48000);
            return true;
        }

        @LuaFunction
        public synchronized void stop() { bufferedUntil = -1; }
    }

    /** A redstone relay whose outputs loop back to its inputs; any change queues {@code redstone}. */
    public static final class Relay extends Fake {
        private final int[] analog = new int[6];
        private final int[] bundled = new int[6];

        @Override public String getType() { return "redstone_relay"; }

        private static int side(String side) throws LuaException {
            var found = ComputerSide.valueOfInsensitive(side);
            if (found == null) throw new LuaException("bad argument #1 (unknown option " + side + ")");
            return found.ordinal();
        }

        private static int level(int level) throws LuaException {
            if (level < 0 || level > 15) throw new LuaException("Expected number in range 0-15");
            return level;
        }

        private void set(int[] values, int side, int value) {
            if (values[side] != value) {
                values[side] = value;
                queueAll("redstone");
            }
        }

        private void queueAll(String event) { for (var computer : computers) computer.queueEvent(event); }

        @LuaFunction public synchronized boolean getInput(String side) throws LuaException { return analog[side(side)] > 0; }
        @LuaFunction public synchronized boolean getOutput(String side) throws LuaException { return analog[side(side)] > 0; }
        @LuaFunction public synchronized void setOutput(String side, boolean on) throws LuaException { set(analog, side(side), on ? 15 : 0); }
        @LuaFunction public synchronized int getAnalogInput(String side) throws LuaException { return analog[side(side)]; }
        @LuaFunction public synchronized int getAnalogOutput(String side) throws LuaException { return analog[side(side)]; }
        @LuaFunction public synchronized void setAnalogOutput(String side, int level) throws LuaException { set(analog, side(side), level(level)); }
        @LuaFunction public synchronized int getBundledInput(String side) throws LuaException { return bundled[side(side)]; }
        @LuaFunction public synchronized int getBundledOutput(String side) throws LuaException { return bundled[side(side)]; }
        @LuaFunction public synchronized void setBundledOutput(String side, int colours) throws LuaException { set(bundled, side(side), colours & 0xFFFF); }

        @LuaFunction
        public synchronized boolean testBundledInput(String side, int mask) throws LuaException {
            return (bundled[side(side)] & mask) == mask;
        }
    }

    /**
     * A disk drive holding floppy 3, labelled {@code spike}: an empty writable disk mounted as
     * {@code disk} (then {@code disk2}, ...), with no audio. Its methods run on the main thread, as in game.
     */
    public static final class Drive extends Fake {
        private final Map<IComputerAccess, String> mounts = new java.util.concurrent.ConcurrentHashMap<>();
        private boolean present = true;
        private String label = "spike";

        @Override public String getType() { return "drive"; }

        @Override
        public synchronized void attach(IComputerAccess computer) {
            super.attach(computer);
            if (present) mount(computer);
        }

        @Override
        public synchronized void detach(IComputerAccess computer) {
            unmount(computer);
            super.detach(computer);
        }

        private void mount(IComputerAccess computer) {
            try {
                var dir = Files.createTempDirectory("cc-headless-disk").toFile();
                var path = computer.mountWritable("disk", new WritableFileMount(dir, 125_000));
                if (path != null) mounts.put(computer, path);
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        }

        private void unmount(IComputerAccess computer) {
            var path = mounts.remove(computer);
            if (path != null) computer.unmount(path);
        }

        private String mountPath(IComputerAccess computer) { return present ? mounts.get(computer) : null; }

        @LuaFunction(mainThread = true) public synchronized boolean isDiskPresent() { return present; }
        @LuaFunction(mainThread = true) public synchronized String getDiskLabel() { return present ? label : null; }
        @LuaFunction(mainThread = true) public synchronized void setDiskLabel(Optional<String> label) { if (present) this.label = label.orElse(null); }
        @LuaFunction(mainThread = true) public synchronized boolean hasData() { return present; }
        @LuaFunction(mainThread = true) public synchronized String getMountPath(IComputerAccess computer) { return mountPath(computer); }
        @LuaFunction(mainThread = true) public synchronized boolean hasAudio() { return false; }
        @LuaFunction(mainThread = true) public synchronized Object getAudioTitle() { return present ? null : false; }
        @LuaFunction(mainThread = true) public void playAudio() {}
        @LuaFunction(mainThread = true) public void stopAudio() {}
        @LuaFunction(mainThread = true) public synchronized Integer getDiskID() { return present ? 3 : null; }

        @LuaFunction(mainThread = true)
        public synchronized void ejectDisk() {
            if (!present) return;
            present = false;
            for (var computer : computers) unmount(computer);
            queueOwn("disk_eject");
        }
    }

    /**
     * A printer with paper for one page: a 25x21 page, written at the cursor. {@code write},
     * the cursor methods and {@code endPage} throw when no page is started, as in game.
     */
    public static final class Printer extends Fake {
        private int paper = 1;
        private int ink = 64;
        private boolean started;
        private int x = 1;
        private int y = 1;

        @Override public String getType() { return "printer"; }

        private void check() throws LuaException { if (!started) throw new LuaException("Page not started"); }

        @LuaFunction(mainThread = true)
        public synchronized boolean newPage() {
            if (paper == 0 || ink == 0) return false;
            paper--;
            ink--;
            started = true;
            x = 1;
            y = 1;
            return true;
        }

        @LuaFunction(mainThread = true)
        public synchronized boolean endPage() throws LuaException {
            check();
            started = false;
            return true;
        }

        @LuaFunction
        public synchronized void write(IArguments args) throws LuaException {
            check();
            x += String.valueOf(args.get(0)).length();
        }

        @LuaFunction public synchronized Object[] getCursorPos() throws LuaException { check(); return new Object[] { x, y }; }
        @LuaFunction public synchronized void setCursorPos(int x, int y) throws LuaException { check(); this.x = x; this.y = y; }
        @LuaFunction public synchronized Object[] getPageSize() throws LuaException { check(); return new Object[] { 25, 21 }; }
        @LuaFunction(mainThread = true) public synchronized void setPageTitle(Optional<String> title) throws LuaException { check(); }
        @LuaFunction public synchronized int getInkLevel() { return ink; }
        @LuaFunction public synchronized int getPaperLevel() { return paper; }
    }

    /** A command block: {@code say ...} succeeds; anything else fails with "Unknown command". */
    public static final class CommandBlock extends Fake {
        private String command = "";

        @Override public String getType() { return "command"; }

        @LuaFunction(mainThread = true) public synchronized String getCommand() { return command; }
        @LuaFunction(mainThread = true) public synchronized void setCommand(String command) { this.command = command; }

        @LuaFunction(mainThread = true)
        public synchronized Object[] runCommand() {
            return command.startsWith("say ") ? new Object[] { true } : new Object[] { false, "Unknown command" };
        }
    }

    /** A neighbouring computer, #7, labelled {@code neighbour}, which starts off. */
    public static final class Neighbour extends Fake {
        private boolean on;

        @Override public String getType() { return "computer"; }

        @LuaFunction public int getID() { return 7; }
        @LuaFunction public String getLabel() { return "neighbour"; }
        @LuaFunction public synchronized boolean isOn() { return on; }
        @LuaFunction public synchronized void turnOn() { on = true; }
        @LuaFunction public synchronized void shutdown() { on = false; }
        @LuaFunction public synchronized void reboot() { on = true; }
    }

    /** A fluid tank holding 4000 mB of water, in one tank. */
    public static final class FluidTank extends Fake {
        private int water = 4000;

        @Override public String getType() { return "create:fluid_tank"; }
        @Override public Set<String> getAdditionalTypes() { return Set.of("fluid_storage"); }

        @LuaFunction(mainThread = true)
        public synchronized Map<Integer, Map<String, Object>> tanks() {
            return water == 0 ? Map.of() : Map.of(1, Map.of("name", "minecraft:water", "amount", water));
        }

        @LuaFunction(mainThread = true)
        public synchronized int pushFluid(IComputerAccess computer, String toName, Optional<Integer> limit, Optional<String> fluid) throws LuaException {
            var target = computer.getAvailablePeripheral(toName);
            if (target == null) throw new LuaException("Target '" + toName + "' does not exist");
            if (!(target instanceof FluidTank)) throw new LuaException("Target '" + toName + "' is not an tank");
            if (fluid.isPresent() && !fluid.get().equals("minecraft:water")) return 0;
            return Math.min(water, limit.orElse(Integer.MAX_VALUE));
        }

        @LuaFunction(mainThread = true)
        public synchronized int pullFluid(IComputerAccess computer, String fromName, Optional<Integer> limit, Optional<String> fluid) throws LuaException {
            return pushFluid(computer, fromName, limit, fluid);
        }
    }

    /** An energy cell at 1200 of 10000 FE. */
    public static final class EnergyCell extends Fake {
        @Override public String getType() { return "thermal:energy_cell"; }
        @Override public Set<String> getAdditionalTypes() { return Set.of("energy_storage"); }

        @LuaFunction(mainThread = true) public int getEnergy() { return 1200; }
        @LuaFunction(mainThread = true) public int getEnergyCapacity() { return 10_000; }
    }

    /**
     * Advanced Peripherals' Chat Box ({@code chat_box}). Each send prints {@code [chat_box] <method>
     * <args joined by |>} (UTF-8 decoded when the last argument asks for it), and starts a 1 s
     * cooldown, like AP's {@code chatMessage} operation. {@code Steve} and {@code Alex} are the players.
     */
    public static final class ChatBox extends Fake {
        private long now;
        private long readyAt;

        @Override public String getType() { return "chat_box"; }
        @Override synchronized void tick(long gameMs) { now = gameMs; }

        private synchronized MethodResult send(String method, IArguments args, int playerIndex, int utf8Index) throws LuaException {
            if (now < readyAt) return MethodResult.of(null, "chatMessage is on cooldown");
            if (playerIndex >= 0 && !Set.of("Steve", "Alex").contains(args.getString(playerIndex))) return MethodResult.of(null, "incorrect player name/uuid");
            readyAt = now + 1000;
            var utf8 = utf8Index >= 0 && args.optBoolean(utf8Index, false);
            var parts = new ArrayList<String>();
            for (var i = 0; i < args.count(); i++) {
                var value = args.get(i);
                parts.add(utf8 && value instanceof String text
                    ? new String(text.getBytes(StandardCharsets.ISO_8859_1), StandardCharsets.UTF_8)
                    : String.valueOf(value));
            }
            say("[chat_box] " + method + " " + String.join("|", parts));
            return MethodResult.of(true);
        }

        @LuaFunction(mainThread = true) public final MethodResult sendMessage(IArguments args) throws LuaException { return send("sendMessage", args, -1, 5); }
        @LuaFunction(mainThread = true) public final MethodResult sendFormattedMessage(IArguments args) throws LuaException { return send("sendFormattedMessage", args, -1, 5); }
        @LuaFunction(mainThread = true) public final MethodResult sendMessageToPlayer(IArguments args) throws LuaException { return send("sendMessageToPlayer", args, 1, 6); }
        @LuaFunction(mainThread = true) public final MethodResult sendFormattedMessageToPlayer(IArguments args) throws LuaException { return send("sendFormattedMessageToPlayer", args, 1, -1); }
        @LuaFunction(mainThread = true) public final MethodResult sendToastToPlayer(IArguments args) throws LuaException { return send("sendToastToPlayer", args, 2, 7); }
        @LuaFunction(mainThread = true) public final MethodResult sendFormattedToastToPlayer(IArguments args) throws LuaException { return send("sendFormattedToastToPlayer", args, 2, 7); }
        @LuaFunction(mainThread = true) public final synchronized long getOperationCooldown(String name) { return Math.max(0, readyAt - now); }
    }

    /**
     * Advanced Peripherals 0.8's Chat Box ({@code chat_box}): one {@code sendMessage},
     * {@code sendFormattedMessage}, {@code sendToast} and {@code sendFormattedToast} each, with the
     * player, prefix and brackets in an options table, and no {@code *ToPlayer} methods. Each send
     * prints {@code [chat_box] <method> <message>|<player or *>|<prefix>} and starts a 1 s cooldown.
     * An unknown player throws, as AP 0.8 does.
     */
    public static final class ChatBoxV8 extends Fake {
        private static final Set<String> PLAYERS = Set.of("Steve", "Alex",
            "00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002");
        private long now;
        private long readyAt;

        @Override public String getType() { return "chat_box"; }
        @Override synchronized void tick(long gameMs) { now = gameMs; }

        private static String text(Map<?, ?> options, String key, String value) {
            var utf8 = Boolean.TRUE.equals(options.get("utf8"));
            return utf8 ? new String(value.getBytes(StandardCharsets.ISO_8859_1), StandardCharsets.UTF_8) : value;
        }

        private synchronized MethodResult send(String method, String message, Map<?, ?> options) throws LuaException {
            if (now < readyAt) return MethodResult.of(null, "chatMessage is on cooldown");
            var player = options.get("player");
            if (player != null && !PLAYERS.contains(String.valueOf(player))) {
                throw new LuaException("Cannot invoke \"net.minecraft.server.level.ServerPlayer.level()\" because \"player\" is null");
            }
            readyAt = now + 1000;
            var prefix = options.get("prefix");
            say("[chat_box] " + method + " " + text(options, "message", message) + "|" + (player == null ? "*" : player) + "|"
                + (prefix == null ? "" : prefix));
            return MethodResult.of(true);
        }

        @LuaFunction(mainThread = true) public final MethodResult sendMessage(String message, Optional<Map<?, ?>> options) throws LuaException { return send("sendMessage", message, options.orElse(Map.of())); }
        @LuaFunction(mainThread = true) public final MethodResult sendFormattedMessage(String json, Optional<Map<?, ?>> options) throws LuaException { return send("sendFormattedMessage", json, options.orElse(Map.of())); }
        @LuaFunction(mainThread = true) public final MethodResult sendToast(Map<?, ?> options) throws LuaException { return send("sendToast", String.valueOf(options.get("message")), options); }
        @LuaFunction(mainThread = true) public final MethodResult sendFormattedToast(Map<?, ?> options) throws LuaException { return send("sendFormattedToast", String.valueOf(options.get("message")), options); }
        @LuaFunction(mainThread = true) public final synchronized long getOperationCooldown(String name) { return Math.max(0, readyAt - now); }
    }

    /**
     * Advanced Peripherals' Player Detector ({@code player_detector}): Steve (with details) and Alex
     * are online. Looking up anyone else throws a NullPointerException, as AP does.
     * {@link PlayerDetector} is AP 0.7's, {@link PlayerDetectorV8} 0.8's.
     */
    public abstract static class DetectorBase extends Fake {
        @Override public String getType() { return "player_detector"; }

        static void known(String name) {
            if (!name.equals("Steve") && !name.equals("Alex")) {
                throw new NullPointerException("Cannot invoke \"net.minecraft.server.level.ServerPlayer.level()\" because \"player\" is null");
            }
        }

        @LuaFunction(mainThread = true) public final String[] getOnlinePlayers() { return new String[] { "Steve", "Alex" }; }
        @LuaFunction(mainThread = true) public final List<String> getPlayersInRange(int range) { return range >= 10 ? List.of("Steve", "Alex") : List.of("Steve"); }
        @LuaFunction(mainThread = true) public final List<String> getPlayersInCubic(int x, int y, int z) { return List.of("Alex"); }
        @LuaFunction(mainThread = true) public final boolean isPlayersInRange(int range) { return range >= 5; }
        @LuaFunction(mainThread = true) public final boolean isPlayerInRange(int range, String username) { known(username); return username.equals("Steve"); }

        static Map<String, Object> info(String name, double x, double z) {
            var info = new HashMap<String, Object>();
            info.put("x", x);
            info.put("y", 64.0);
            info.put("z", z);
            if (name.equals("Steve")) {
                info.put("uuid", "00000000-0000-0000-0000-000000000001");
                info.put("name", "Steve");
                info.put("dimension", "minecraft:overworld");
                info.put("yaw", 90.0);
                info.put("pitch", 0.0);
                info.put("eyeHeight", 1.62);
                info.put("health", 18.0);
                info.put("maxHealth", 20.0);
                info.put("airSupply", 300);
                info.put("respawnDimension", "minecraft:overworld");
                info.put("respawnAngle", 0.0);
            }
            return info;
        }
    }

    /** AP 0.7's Player Detector: {@code getPlayerPos} (also {@code getPlayer}) rounds to the decimals asked for. */
    public static final class PlayerDetector extends DetectorBase {
        @LuaFunction(value = { "getPlayerPos", "getPlayer" }, mainThread = true)
        public final Map<String, Object> getPlayerPos(IArguments args) throws LuaException {
            var name = args.getString(0);
            known(name);
            var unit = Math.pow(10, Math.min(args.optInt(1, 0), 4));
            return info(name, Math.floor(10.567 * unit) / unit, Math.floor(-3.25 * unit) / unit);
        }
    }

    /**
     * AP 0.8's Player Detector: only {@code getPlayer}, with the exact position, and {@code nil} for a
     * player who isn't online.
     */
    public static final class PlayerDetectorV8 extends DetectorBase {
        @LuaFunction(mainThread = true)
        public final Map<String, Object> getPlayer(String name, Optional<Boolean> detailed) {
            if (!name.equals("Steve") && !name.equals("Alex")) return null;
            return info(name, 10.567, -3.25);
        }
    }

    /**
     * Advanced Peripherals' Environment Detector ({@code environment_detector}): a sunny plains day.
     * {@code scanEntities} finds a zombie, past 8 blocks fails, and has a 2 s cooldown. No Mekanism, so
     * no radiation methods.
     */
    public static final class EnvironmentDetector extends Fake {
        private long now;
        private long readyAt;

        @Override public String getType() { return "environment_detector"; }
        @Override synchronized void tick(long gameMs) { now = gameMs; }

        @LuaFunction(mainThread = true) public final String getBiome() { return "minecraft:plains"; }
        @LuaFunction(mainThread = true) public final String getDimension() { return "minecraft:overworld"; }
        @LuaFunction(mainThread = true) public final Set<String> listDimensions() { return Set.of("overworld"); }
        @LuaFunction(mainThread = true) public final int getBlockLightLevel() { return 7; }
        @LuaFunction(mainThread = true) public final int getSkyLightLevel() { return 15; }
        @LuaFunction(mainThread = true) public final int getDayLightLevel() { return 12; }
        @LuaFunction(mainThread = true) public final long getTime() { return 6000; }
        @LuaFunction(mainThread = true) public final boolean isRaining() { return false; }
        @LuaFunction(mainThread = true) public final boolean isThunder() { return false; }
        @LuaFunction(mainThread = true) public final boolean isSunny() { return true; }
        @LuaFunction(mainThread = true) public final boolean isSlimeChunk() { return true; }
        @LuaFunction(mainThread = true) public final int getMoonId() { return 2; }
        @LuaFunction(mainThread = true) public final String getMoonName() { return "Third quarter"; }
        @LuaFunction(mainThread = true) public final MethodResult canSleepHere() { return MethodResult.of(false); }

        @LuaFunction(mainThread = true)
        public final MethodResult canSleepPlayer(String name) {
            return name.equals("Steve") ? MethodResult.of(true) : MethodResult.of(false, "player_not_online");
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult scanEntities(IArguments args) throws LuaException {
            var radius = args.getInt(0);
            if (now < readyAt) return MethodResult.of(null, "scanEntities is on cooldown");
            if (radius > 8) return MethodResult.of(null, "Radius exceeds max value");
            readyAt = now + 2000;
            var zombie = new HashMap<String, Object>();
            zombie.put("id", 42);
            zombie.put("uuid", "00000000-0000-0000-0000-00000000002a");
            zombie.put("name", "Zombie");
            zombie.put("tags", List.of());
            zombie.put("canFreeze", true);
            zombie.put("isGlowing", false);
            zombie.put("isInWall", false);
            zombie.put("health", 20.0);
            zombie.put("maxHealth", 20.0);
            zombie.put("x", 2.5);
            zombie.put("y", 0.0);
            zombie.put("z", -1.5);
            return MethodResult.of(List.of(zombie));
        }

        @LuaFunction public final MethodResult scanCost(int radius) { return MethodResult.of(radius * 2); }
        @LuaFunction(mainThread = true) public final synchronized long getOperationCooldown(String name) { return Math.max(0, readyAt - now); }
        @LuaFunction(mainThread = true) public final int getFuelLevel() { return 500; }
        @LuaFunction(mainThread = true) public final int getMaxFuelLevel() { return 1000; }
    }

    /**
     * An Advanced Peripherals automata core on a turtle: looks at stone and no entity, digs with a 1 s
     * cooldown, has no Compass to place with, finds a dropped apple it can't pick up, and charges 5
     * fuel from a battery.
     */
    public static class AutomataCore extends Fake {
        private final String type;
        private long now;
        private long digReadyAt;
        private int fuel = 500;
        private int rate = 1;

        AutomataCore(String type) { this.type = type; }

        @Override public String getType() { return type; }
        @Override synchronized void tick(long gameMs) { now = gameMs; }

        @LuaFunction(mainThread = true)
        public final MethodResult lookAtBlock(IArguments args) throws LuaException {
            if (args.optTable(0).map(options -> options.containsKey("pitch")).orElse(false)) return MethodResult.of(null, "No block find");
            return MethodResult.of(Map.of("name", "minecraft:stone", "tags", List.of("minecraft:block/c:stones")));
        }

        @LuaFunction(mainThread = true) public final MethodResult lookAtEntity(IArguments args) { return MethodResult.of(null, "No entity find"); }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult digBlock(IArguments args) {
            if (now < digReadyAt) return MethodResult.of(null, "dig is on cooldown");
            digReadyAt = now + 1000;
            return MethodResult.of(true);
        }

        @LuaFunction(mainThread = true) public final MethodResult useOnBlock(IArguments args) { return MethodResult.of(true, "CONSUME"); }
        @LuaFunction(mainThread = true) public final MethodResult placeBlock(IArguments args) { return MethodResult.of(false, "COMPASS_NOT_EQUIPPED"); }

        @LuaFunction(mainThread = true)
        public final List<Map<String, Object>> scanItems() {
            var apple = new HashMap<String, Object>();
            apple.put("name", "minecraft:apple");
            apple.put("count", 3);
            apple.put("displayName", "Apple");
            apple.put("maxStackSize", 64);
            apple.put("tags", List.of("minecraft:item/c:foods"));
            apple.put("entityID", 77);
            return List.of(apple);
        }

        @LuaFunction(mainThread = true) public final MethodResult collectItems(IArguments args) { return MethodResult.of(null, "Nothing to take"); }
        @LuaFunction(mainThread = true) public final MethodResult collectSpecificItem(IArguments args) throws LuaException { args.getString(0); return MethodResult.of(true); }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult chargeTurtle(IArguments args) {
            fuel += 5;
            return MethodResult.of(true, 5);
        }

        @LuaFunction
        public final Map<String, Object> getConfiguration() {
            var dig = Map.<String, Object>of("name", "dig", "type", "SingleOperation", "baseCooldown", 1000, "baseCost", 1);
            return Map.of("interactionRadius", 2, "maxFuelConsumptionRate", 2, "dig", dig);
        }

        @LuaFunction(mainThread = true) public final synchronized int getFuelLevel() { return fuel; }
        @LuaFunction(mainThread = true) public final int getMaxFuelLevel() { return 100000; }
        @LuaFunction(mainThread = true) public final synchronized int getFuelConsumptionRate() { return rate; }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult setFuelConsumptionRate(int value) {
            if (value < 1) return MethodResult.of(null, "Too small fuel consumption rate");
            if (value > 2) return MethodResult.of(null, "Too big fuel consumption rate");
            rate = value;
            return MethodResult.of(true);
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult getOperationCooldown(String name) {
            if (name.equals("dig")) return MethodResult.of(Math.max(0, digReadyAt - now));
            if (List.of("useOnBlock", "suck", "accurePlace", "warp", "useOnAnimal", "captureAnimal").contains(name)) return MethodResult.of(0);
            return MethodResult.of(null, "Cannot find this operation");
        }
    }

    /** A Weak Automata Core ({@code weak_automata}) with no mechanical soul to feed. */
    public static final class WeakAutomata extends AutomataCore {
        WeakAutomata() { super("weak_automata"); }

        @LuaFunction(mainThread = true) public final MethodResult feedSoul() { return MethodResult.of(null, "Well, you should feed correct mechanical soul!"); }
    }

    /**
     * An End Automata Core ({@code end_automata}): saved points, 12 blocks away each. Like AP, the
     * distance and cost of an unknown point are measured to 0,0,0.
     */
    public static final class EndAutomata extends AutomataCore {
        private final Set<String> points = new TreeSet<>();

        EndAutomata() { super("end_automata"); }

        @LuaFunction(mainThread = true) public final synchronized MethodResult savePoint(String name) { points.add(name); return MethodResult.of(true); }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult deletePoint(String name) {
            return points.remove(name) ? MethodResult.of(true) : MethodResult.of(null, "Cannot find point to delete");
        }

        @LuaFunction(mainThread = true) public final synchronized List<String> points() { return new ArrayList<>(points); }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult warpToPoint(String name) {
            return points.contains(name) ? MethodResult.of(true) : MethodResult.of(null, "Cannot find point to teleport");
        }

        @LuaFunction(mainThread = true) public final synchronized int distanceToPoint(String name) { return points.contains(name) ? 12 : 140; }
        @LuaFunction(mainThread = true) public final synchronized int estimateWarpCost(String name) { return points.contains(name) ? 4 : 12; }
    }

    /**
     * An overpowered Husbandry Automata Core ({@code overpowered_husbandry_automata}) next to a cow.
     * Like AP, {@code getCapturedAnimal} throws when it holds nothing.
     */
    public static final class HusbandryAutomata extends AutomataCore {
        private boolean holding;

        HusbandryAutomata() { super("overpowered_husbandry_automata"); }

        private static HashMap<String, Object> cow() {
            var cow = new HashMap<String, Object>();
            cow.put("id", 7);
            cow.put("uuid", "00000000-0000-0000-0000-000000000007");
            cow.put("name", "Cow");
            cow.put("tags", List.of());
            cow.put("canFreeze", true);
            cow.put("isGlowing", false);
            cow.put("isInWall", false);
            cow.put("health", 10.0);
            cow.put("maxHealth", 10.0);
            cow.put("baby", false);
            cow.put("inLove", false);
            cow.put("aggressive", false);
            return cow;
        }

        @LuaFunction(mainThread = true) public final MethodResult useOnAnimal(IArguments args) { return MethodResult.of(true, "SUCCESS"); }
        @LuaFunction(mainThread = true) public final MethodResult inspectAnimal(IArguments args) { return MethodResult.of(cow()); }

        @LuaFunction(mainThread = true)
        public final List<Map<String, Object>> searchAnimals() {
            var cow = cow();
            cow.put("x", 1.5);
            cow.put("y", 0.0);
            cow.put("z", -0.5);
            return List.of(cow);
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult captureAnimal(IArguments args) {
            if (holding) return MethodResult.of(null, "Another entity already captured");
            holding = true;
            return MethodResult.of(true);
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult releaseAnimal() {
            if (!holding) return MethodResult.of(null, "No entity is stored");
            holding = false;
            return MethodResult.of(true);
        }

        @LuaFunction(mainThread = true)
        public final synchronized Map<String, Object> getCapturedAnimal() {
            if (!holding) throw new NullPointerException("Cannot invoke \"java.util.Optional.get()\" because the return value of \"getDataStorage().get()\" is null");
            return cow();
        }
    }

    /** Advanced Peripherals' Compass turtle upgrade ({@code compass}), facing north. */
    public static final class Compass extends Fake {
        @Override public String getType() { return "compass"; }

        @LuaFunction(mainThread = true) public final String getFacing() { return "north"; }
    }

    /** Advanced Peripherals' Chunky turtle upgrade ({@code chunky}): no methods. */
    public static final class Chunky extends Fake {
        @Override public String getType() { return "chunky"; }
    }

    /** Advanced Peripherals' Geo Scanner ({@code geo_scanner}): an iron ore and stone nearby. */
    public static final class GeoScanner extends Fake {
        @Override public String getType() { return "geo_scanner"; }

        private static Map<String, Object> block(String name, int x, int y, int z, List<String> tags) {
            return Map.of("name", name, "x", x, "y", y, "z", z, "tags", tags);
        }

        @LuaFunction(mainThread = true)
        public final MethodResult scan(IArguments args) throws LuaException {
            if (args.getInt(0) > 16) return MethodResult.of(null, "Radius is exceed max value");
            return MethodResult.of(List.of(
                block("minecraft:iron_ore", 1, -2, 0, List.of("minecraft:block/c:ores/iron", "minecraft:block/c:ores")),
                block("minecraft:stone", 0, -1, 0, List.of())));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult chunkAnalyze() { return MethodResult.of(Map.of("minecraft:iron_ore", 12, "minecraft:coal_ore", 30)); }

        @LuaFunction public final MethodResult cost(int radius) { return radius > 16 ? MethodResult.of(null, "Radius is exceed max value") : MethodResult.of(radius); }
    }

    /**
     * An Advanced Peripherals crafting job, as AP returns it: an object with {@code @LuaFunction}
     * methods, which CC hands to Lua as a table of functions.
     */
    public static final class CraftJob {
        final long id;
        final String item;
        final long amount;
        final boolean missing;
        final long startedAt;
        final IComputerAccess computer;
        int stage;
        boolean done;
        boolean failed;
        boolean canceled;
        String message;

        CraftJob(long id, String item, long amount, boolean missing, long startedAt, IComputerAccess computer) {
            this.id = id;
            this.item = item;
            this.amount = amount;
            this.missing = missing;
            this.startedAt = startedAt;
            this.computer = computer;
        }

        synchronized void tick(long gameMs) {
            if (done || failed || canceled) return;
            if (stage == 0 && gameMs >= startedAt + 100) { stage = 1; fire(false, "CALCULATION_STARTED"); }
            else if (stage == 1 && gameMs >= startedAt + 200) {
                stage = 2;
                if (missing) { failed = true; fire(true, "MISSING_ITEMS"); }
                else fire(false, "CRAFTING_STARTED");
            } else if (stage == 2 && gameMs >= startedAt + 1000) { done = true; fire(false, "JOB_DONE"); }
        }

        private void fire(boolean error, String message) {
            this.message = message;
            computer.queueEvent("ae_crafting", error, id, message);
        }

        @LuaFunction public final long getId() { return id; }
        @LuaFunction public final synchronized boolean isDone() { return done; }
        @LuaFunction public final synchronized boolean isCanceled() { return canceled; }
        @LuaFunction public final synchronized boolean isCraftingStarted() { return stage >= 2 && !failed; }
        @LuaFunction public final synchronized boolean isCalculationStarted() { return stage >= 1; }
        @LuaFunction public final synchronized boolean isCalculationNotSuccessful() { return failed; }
        @LuaFunction public final synchronized boolean hasErrorOccurred() { return failed; }
        @LuaFunction public final synchronized String getDebugMessage() { return message; }
        @LuaFunction public final Object getRequestedItem() { return MeBridge.stack(item, amount, true); }
        @LuaFunction public final synchronized long getTotalItems() { return stage >= 2 ? amount : -1; }
        @LuaFunction public final synchronized long getItemProgress() { return done ? amount : 0; }
        @LuaFunction public final Object getEmittedItems() { return List.of(); }
        @LuaFunction public final Object getUsedItems() { return List.of(); }
        @LuaFunction public final synchronized Object getMissingItems() { return failed ? List.of(MeBridge.stack("minecraft:diamond", amount, false)) : List.of(); }
        @LuaFunction public final Object getFinalOutput() { return MeBridge.stack(item, amount, true); }
        @LuaFunction public final synchronized boolean cancel() { if (done || failed) return false; canceled = true; return true; }
    }

    /**
     * Advanced Peripherals' ME Bridge ({@code me_bridge}) on a small AE2 network: 128 iron ingots
     * (craftable), 64 cobblestone and 4000 mB of water. Crafting iron takes a second of game time;
     * crafting diamonds fails with MISSING_ITEMS. Exports only reach {@code up}. No Applied
     * Mekanistics, so chemicals fail with ADDON_NOT_LOADED.
     */
    public static final class MeBridge extends Fake {
        private long now;
        private long nextId = 1;
        private final List<CraftJob> jobs = new CopyOnWriteArrayList<>();

        @Override public String getType() { return "me_bridge"; }

        @Override
        synchronized void tick(long gameMs) {
            now = gameMs;
            for (var job : jobs) job.tick(gameMs);
        }

        static Map<String, Object> stack(String name, long count, boolean craftable) {
            var stack = new HashMap<String, Object>();
            stack.put("name", name);
            stack.put("count", count);
            stack.put("displayName", name.equals("minecraft:iron_ingot") ? "Iron Ingot" : name.equals("minecraft:diamond") ? "Diamond" : "Cobblestone");
            stack.put("maxStackSize", 64);
            stack.put("tags", name.equals("minecraft:iron_ingot") ? List.of("minecraft:item/c:ingots/iron", "minecraft:item/c:ingots") : List.of());
            stack.put("fingerprint", Integer.toHexString(name.hashCode()));
            stack.put("components", Map.of());
            stack.put("isCraftable", craftable);
            return stack;
        }

        private static List<Map<String, Object>> items() {
            return List.of(stack("minecraft:iron_ingot", 128, true), stack("minecraft:cobblestone", 64, false));
        }

        private static String nameOf(Map<?, ?> filter) {
            var name = filter.get("name");
            return name instanceof String text ? text : "";
        }

        private static boolean matches(Map<String, Object> stack, Map<?, ?> filter) {
            var name = nameOf(filter);
            if (name.startsWith("#")) return ((List<?>) stack.get("tags")).contains("minecraft:item/" + name.substring(1));
            return name.isEmpty() || stack.get("name").equals(name);
        }

        @LuaFunction(mainThread = true) public final boolean isConnected() { return true; }
        @LuaFunction(mainThread = true) public final MethodResult isOnline() { return MethodResult.of(true); }

        @LuaFunction(mainThread = true)
        public final MethodResult getItem(IArguments args) throws LuaException {
            var filter = args.getTable(0);
            if (filter.isEmpty()) return MethodResult.of(null, "EMPTY_FILTER");
            return MethodResult.of(items().stream().filter(stack -> matches(stack, filter)).findFirst().orElse(null));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult getItems(IArguments args) throws LuaException {
            var filter = args.optTable(0).orElse(Map.of());
            return MethodResult.of(items().stream().filter(stack -> matches(stack, filter)).toList());
        }

        @LuaFunction(mainThread = true)
        public final MethodResult getCraftableItems(IArguments args) throws LuaException {
            return MethodResult.of(List.of(stack("minecraft:iron_ingot", 0, true)));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult getFluids(IArguments args) {
            var water = new HashMap<String, Object>();
            water.put("name", "minecraft:water");
            water.put("count", 4000);
            water.put("displayName", "Water");
            water.put("tags", List.of("minecraft:fluid/minecraft:water"));
            water.put("fluidType", Map.of("viscosity", 1000, "density", 1000, "temperature", 300));
            water.put("components", Map.of());
            water.put("fingerprint", "w");
            water.put("isCraftable", false);
            return MethodResult.of(List.of(water));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult getChemicals(IArguments args) { return MethodResult.of(null, "ADDON_NOT_LOADED_APP_MEKANISTICS"); }

        @LuaFunction(mainThread = true)
        public final MethodResult exportItem(IComputerAccess computer, IArguments args) throws LuaException {
            var filter = args.getTable(0);
            var target = args.getString(1);
            if (!target.equals("up")) return MethodResult.of(0, "INVENTORY_NOT_FOUND");
            var count = filter.get("count");
            return MethodResult.of(count instanceof Number number ? number.intValue() : 64, null);
        }

        @LuaFunction(mainThread = true) public final MethodResult getStoredEnergy() { return MethodResult.of(1600.0); }
        @LuaFunction(mainThread = true) public final MethodResult getEnergyCapacity() { return MethodResult.of(8000.0); }
        @LuaFunction(mainThread = true) public final MethodResult getEnergyUsage() { return MethodResult.of(12.5); }
        @LuaFunction(mainThread = true) public final MethodResult getAverageEnergyInput() { return MethodResult.of(20.0); }
        @LuaFunction(mainThread = true) public final MethodResult getTotalItemStorage() { return MethodResult.of(1000); }
        @LuaFunction(mainThread = true) public final MethodResult getUsedItemStorage() { return MethodResult.of(192); }
        @LuaFunction(mainThread = true) public final MethodResult getAvailableItemStorage() { return MethodResult.of(808); }

        @LuaFunction(mainThread = true)
        public final MethodResult getCraftingCPUs() {
            return MethodResult.of(List.of(Map.of("name", "Main CPU", "storage", 65536, "coProcessors", 2, "isBusy", false, "selectionMode", "ANY")));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult isCraftable(IArguments args) throws LuaException {
            var filter = args.getTable(0);
            return MethodResult.of("item".equals(filter.get("type")) && nameOf(filter).equals("minecraft:iron_ingot"));
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult craftItem(IComputerAccess computer, IArguments args) throws LuaException {
            var filter = args.getTable(0);
            var name = nameOf(filter);
            if (name.isEmpty()) return MethodResult.of(null, "EMPTY_FILTER");
            if (!name.equals("minecraft:iron_ingot") && !name.equals("minecraft:diamond")) return MethodResult.of(null, "NOT_CRAFTABLE");
            var count = filter.get("count");
            var job = new CraftJob(nextId++, name, count instanceof Number number ? number.longValue() : 64, name.equals("minecraft:diamond"), now, computer);
            jobs.add(job);
            return MethodResult.of(job);
        }

        @LuaFunction(mainThread = true)
        public final MethodResult getCraftingTask(int id) {
            return MethodResult.of(jobs.stream().filter(job -> job.id == id).findFirst().orElse(null));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult getPatterns(IArguments args) throws LuaException {
            var pattern = new HashMap<String, Object>();
            var ingot = stack("minecraft:iron_ingot", 9, true);
            pattern.put("primaryOutput", ingot);
            pattern.put("outputs", List.of(ingot));
            pattern.put("inputs", List.of(Map.of("primaryInput", stack("minecraft:cobblestone", 1, false), "multiplier", 9)));
            pattern.put("patternType", "crafting");
            var filter = args.optTable(0).orElse(Map.of());
            if (filter.isEmpty()) return MethodResult.of(List.of(pattern));
            var output = filter.get("output");
            if (output instanceof Map<?, ?> wanted && nameOf(wanted).equals("minecraft:iron_ingot")) return MethodResult.of(pattern);
            return MethodResult.of(null, "NOT_FOUND");
        }
    }

    /**
     * A barrel ({@code minecraft:barrel}, also {@code inventory}) that a storage network exports into:
     * it takes at most 1728 items in all, then refuses more.
     */
    public static final class Bin extends Fake {
        static final long CAPACITY = 1728;
        private final Map<String, Long> held = new TreeMap<>();

        @Override public String getType() { return "minecraft:barrel"; }
        @Override public Set<String> getAdditionalTypes() { return Set.of("inventory"); }

        synchronized long accept(String name, long count) {
            var total = held.values().stream().mapToLong(Long::longValue).sum();
            var moved = Math.max(0, Math.min(count, CAPACITY - total));
            if (moved > 0) held.merge(name, moved, Long::sum);
            return moved;
        }

        @LuaFunction(mainThread = true) public synchronized int size() { return 27; }

        @LuaFunction(mainThread = true)
        public synchronized Map<Integer, Map<String, Object>> list() {
            var result = new LinkedHashMap<Integer, Map<String, Object>>();
            var slot = 1;
            for (var entry : held.entrySet()) result.put(slot++, Map.of("name", entry.getKey(), "count", entry.getValue()));
            return result;
        }
    }

    /**
     * A crafting job on a {@link Network}: calculates for 100 ms, crafts for a second plus a
     * millisecond per item, then adds its output to the network. A job whose recipe is short of
     * inputs fails with {@code MISSING_ITEMS} after its calculation.
     */
    public static final class NetJob {
        final StorageNet network;
        final long id;
        final String uuid;
        final String item;
        final long amount;
        final boolean missing;
        final boolean external;
        final long startedAt;
        final IComputerAccess computer;
        int stage;
        boolean done;
        boolean failed;
        boolean canceled;
        String message;

        NetJob(StorageNet network, long id, String item, long amount, boolean missing, boolean external, long startedAt, IComputerAccess computer) {
            this.network = network;
            this.id = id;
            this.uuid = "00000000-0000-0000-0000-" + String.format("%012d", id);
            this.item = item;
            this.amount = amount;
            this.missing = missing;
            this.external = external;
            this.startedAt = startedAt;
            this.computer = computer;
        }

        boolean active() { return !done && !failed && !canceled; }

        long duration() { return external ? 3_600_000 : 1000 + amount; }

        long crafted(long now) {
            if (done) return amount;
            if (stage < 2 || failed) return 0;
            return Math.min(amount - 1, amount * Math.max(0, now - startedAt - 100) / duration());
        }

        synchronized void tick(long now) {
            if (!active()) return;
            if (stage == 0 && now >= startedAt + 50) { stage = 1; fire(false, "CALCULATION_STARTED"); }
            else if (stage == 1 && now >= startedAt + 100) {
                stage = 2;
                if (missing) { failed = true; fire(true, "MISSING_ITEMS"); }
                else fire(false, "CRAFTING_STARTED");
            } else if (stage == 2 && now >= startedAt + 100 + duration()) {
                done = true;
                network.add(item, amount);
                fire(false, "JOB_DONE");
            }
        }

        private void fire(boolean error, String message) {
            this.message = message;
            if (computer != null) computer.queueEvent(network.me ? "ae_crafting" : "rs_crafting", error, id, message);
        }

        Map<String, Object> task(long now) {
            var task = new HashMap<String, Object>();
            task.put("id", uuid);
            task.put(network.v8 ? "bridgeId" : "bridge_id", external ? -1 : id);
            task.put("quantity", amount);
            task.put("crafted", crafted(now));
            task.put("completion", (double) crafted(now) / amount);
            task.put("resource", network.stack(item, amount));
            return task;
        }

        @LuaFunction public final long getId() { return id; }
        @LuaFunction public final synchronized boolean isDone() { return done; }
        @LuaFunction public final synchronized boolean isCanceled() { return canceled; }
        @LuaFunction public final synchronized boolean isCraftingStarted() { return stage >= 2 && !failed; }
        @LuaFunction public final synchronized boolean isCalculationStarted() { return stage >= 1; }
        @LuaFunction public final synchronized boolean isCalculationNotSuccessful() { return failed; }
        @LuaFunction public final synchronized boolean hasErrorOccurred() { return failed; }
        @LuaFunction public final synchronized String getDebugMessage() { return message; }
        @LuaFunction public final Object getRequestedItem() { return network.stack(item, amount); }
        @LuaFunction public final synchronized long getTotalItems() { return stage >= 2 ? amount : -1; }
        @LuaFunction public final synchronized long getItemProgress() { return crafted(network.now); }
        @LuaFunction public final Object getEmittedItems() { return List.of(); }
        @LuaFunction public final Object getUsedItems() { return List.of(); }
        @LuaFunction public final synchronized Object getMissingItems() { return failed ? List.of(network.stack("minecraft:quartz", 8)) : List.of(); }
        @LuaFunction public final Object getFinalOutput() { return network.stack(item, amount); }
        @LuaFunction public final synchronized boolean cancel() { if (!active()) return false; canceled = true; return true; }
    }

    /**
     * A stateful storage network behind an ME Bridge ({@code me_bridge}) or, with {@code me} false,
     * an RS Bridge ({@code rs_bridge}), for Storage Brain: a few dozen items, water and lava (and,
     * on RS, hydrogen), patterns for stone, glass, torches, iron ingots and a processor that is short
     * of quartz, and a piston job someone else started. Crafts add to storage when they finish;
     * exports go to a {@link Bin} by peripheral name. {@link Network} has Advanced Peripherals 0.7's
     * method names and arguments, {@link NetworkV8} 0.8's.
     */
    public abstract static class StorageNet extends Fake {
        final boolean me;
        final boolean v8;
        long now;
        private long nextId = 1;
        private final Map<String, Long> items = new LinkedHashMap<>();
        private final Map<String, Long> fluids = new LinkedHashMap<>();
        private final Map<String, Long> chemicals = new LinkedHashMap<>();
        private final Set<String> craftable = Set.of("minecraft:stone", "minecraft:glass", "minecraft:torch", "minecraft:iron_ingot", "ae2:logic_processor", "minecraft:piston");
        private final List<NetJob> jobs = new CopyOnWriteArrayList<>();

        StorageNet(boolean me, boolean v8) {
            this.me = me;
            this.v8 = v8;
            String[][] start = {
                { "minecraft:cobblestone", "1204332" }, { "minecraft:dirt", "14000" }, { "minecraft:glass", "6200" },
                { "minecraft:stone", "3104" }, { "minecraft:iron_ingot", "890" }, { "minecraft:torch", "800" },
                { "minecraft:oak_log", "340" }, { "minecraft:redstone", "2048" }, { "minecraft:diamond", "42" },
                { "minecraft:gold_ingot", "512" }, { "minecraft:coal", "3300" }, { "minecraft:sand", "9100" },
                { "minecraft:gravel", "4400" }, { "minecraft:oak_planks", "1280" }, { "minecraft:stick", "960" },
                { "minecraft:copper_ingot", "2210" }, { "minecraft:emerald", "17" }, { "minecraft:lapis_lazuli", "640" },
                { "minecraft:quartz", "4" }, { "minecraft:string", "230" }, { "minecraft:bone", "180" },
                { "minecraft:wheat", "2600" }, { "minecraft:carrot", "1500" }, { "minecraft:potato", "1720" },
                { "minecraft:leather", "96" }, { "minecraft:flint", "350" }, { "minecraft:obsidian", "128" },
                { "minecraft:andesite", "7000" }, { "minecraft:diorite", "5100" }, { "minecraft:granite", "6300" },
                { "ae2:silicon", "320" }, { "ae2:certus_quartz_crystal", "210" }, { "ae2:logic_processor", "12" },
            };
            for (var entry : start) items.put(entry[0], Long.parseLong(entry[1]));
            fluids.put("minecraft:water", 64000L);
            fluids.put("minecraft:lava", 12000L);
            if (!me) chemicals.put("mekanism:hydrogen", 5000L);
            jobs.add(new NetJob(this, 900, "minecraft:piston", 64, false, true, -100, null));
            jobs.get(0).stage = 2;
        }

        @Override
        synchronized void tick(long gameMs) {
            now = gameMs;
            for (var job : jobs) job.tick(gameMs);
        }

        synchronized void add(String name, long amount) { items.merge(name, amount, Long::sum); }

        static String display(String name) {
            var path = name.substring(name.indexOf(':') + 1);
            var words = new ArrayList<String>();
            for (var word : path.split("_")) words.add(Character.toUpperCase(word.charAt(0)) + word.substring(1));
            return String.join(" ", words);
        }

        private Object tags(String name) {
            if (!name.equals("minecraft:iron_ingot")) return List.of();
            return v8 ? Map.of("c:ingots/iron", true, "c:ingots", true) : List.of("c:ingots/iron", "c:ingots");
        }

        Map<String, Object> stack(String name, long count) {
            var stack = new HashMap<String, Object>();
            stack.put("name", name);
            stack.put("count", count);
            stack.put("displayName", display(name));
            stack.put("maxStackSize", 64);
            stack.put("tags", tags(name));
            stack.put(v8 ? "nbt" : "fingerprint", Integer.toHexString(name.hashCode()));
            stack.put("components", Map.of());
            stack.put("isCraftable", craftable.contains(name));
            return stack;
        }

        private Map<String, Object> fluid(String name, long count) {
            var stack = new HashMap<String, Object>();
            stack.put("name", name);
            stack.put("count", count);
            stack.put("displayName", display(name));
            stack.put("tags", tags(name));
            stack.put(v8 ? "nbt" : "fingerprint", Integer.toHexString(name.hashCode()));
            stack.put("components", Map.of());
            stack.put("isCraftable", false);
            return stack;
        }

        private static String nameOf(Map<?, ?> filter) {
            var name = filter.get("name");
            return name instanceof String text ? text : "";
        }

        private static long countOf(Map<?, ?> filter, long fallback) {
            var count = filter.get("count");
            return count instanceof Number number ? number.longValue() : fallback;
        }

        @LuaFunction(mainThread = true) public final boolean isConnected() { return true; }
        @LuaFunction(mainThread = true) public final MethodResult isOnline() { return MethodResult.of(true); }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult getItems(IArguments args) {
            var list = new ArrayList<Object>();
            items.forEach((name, count) -> { if (count > 0) list.add(stack(name, count)); });
            return MethodResult.of(list);
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult getItem(IArguments args) throws LuaException {
            var name = nameOf(args.getTable(0));
            var count = items.getOrDefault(name, 0L);
            if (count > 0) return MethodResult.of(stack(name, count));
            return v8 ? MethodResult.of((Object) null) : MethodResult.of(null, "NOT_FOUND");
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult getFluids(IArguments args) {
            var list = new ArrayList<Object>();
            fluids.forEach((name, count) -> list.add(fluid(name, count)));
            return MethodResult.of(list);
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult getChemicals(IArguments args) {
            if (me) return MethodResult.of(null, "ADDON_NOT_LOADED_APP_MEKANISTICS");
            var list = new ArrayList<Object>();
            chemicals.forEach((name, count) -> list.add(fluid(name, count)));
            return MethodResult.of(list);
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult getCraftableItems(IArguments args) {
            var list = new ArrayList<Object>();
            for (var name : craftable) list.add(stack(name, items.getOrDefault(name, 0L)));
            return MethodResult.of(list);
        }

        @LuaFunction(mainThread = true)
        public final MethodResult getCraftableFluids(IArguments args) { return MethodResult.of(List.of()); }

        @LuaFunction(mainThread = true)
        public final MethodResult getCraftableChemicals(IArguments args) { return MethodResult.of(List.of()); }

        @LuaFunction(mainThread = true)
        public final MethodResult isCraftable(IArguments args) throws LuaException {
            var filter = args.getTable(0);
            return MethodResult.of("item".equals(filter.get("type")) && craftable.contains(nameOf(filter)));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult isCrafting(IArguments args) throws LuaException {
            var name = nameOf(args.getTable(0));
            return MethodResult.of(jobs.stream().anyMatch(job -> job.active() && job.item.equals(name)));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult cancelCraftingTasks(IArguments args) throws LuaException {
            var name = nameOf(args.getTable(0));
            var canceled = jobs.stream().filter(job -> job.active() && job.item.equals(name)).map(NetJob::cancel).filter(b -> b).count();
            return MethodResult.of(canceled);
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult craftItem(IComputerAccess computer, IArguments args) throws LuaException {
            var filter = args.getTable(0);
            var name = nameOf(filter);
            if (name.isEmpty()) return MethodResult.of(null, "EMPTY_FILTER");
            if (!craftable.contains(name)) return MethodResult.of(null, "NOT_CRAFTABLE");
            var job = new NetJob(this, nextId++, name, countOf(filter, 64), name.equals("ae2:logic_processor"), false, now, computer);
            jobs.add(job);
            return MethodResult.of(job);
        }

        @LuaFunction(mainThread = true)
        public final MethodResult craftFluid(IArguments args) { return MethodResult.of(null, "NOT_CRAFTABLE"); }

        @LuaFunction(mainThread = true)
        public final MethodResult getCraftingTask(int id) {
            return jobs.stream().filter(job -> job.id == id && !job.external).findFirst()
                .map(job -> MethodResult.of(job)).orElse(MethodResult.of(null, "NOT_FOUND"));
        }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult getCraftingTasks() {
            var list = new ArrayList<Object>();
            for (var job : jobs) if (job.active() && job.stage >= 2) list.add(job.task(now));
            return MethodResult.of(list);
        }

        synchronized MethodResult exportItemTo(IComputerAccess computer, Map<?, ?> filter, String to) {
            var name = nameOf(filter);
            var target = computer.getAvailablePeripheral(to);
            if (!(target instanceof Bin bin)) return MethodResult.of(0, "INVENTORY_NOT_FOUND");
            var stored = items.getOrDefault(name, 0L);
            if (stored == 0) return MethodResult.of(0, "ITEM_NOT_FOUND");
            var moved = bin.accept(name, Math.min(stored, countOf(filter, 64)));
            items.put(name, stored - moved);
            return MethodResult.of(moved);
        }

        MethodResult exportFluidTo(IComputerAccess computer, String to) {
            return computer.getAvailablePeripheral(to) instanceof Bin ? MethodResult.of(0) : MethodResult.of(0, "INVENTORY_NOT_FOUND");
        }

        @LuaFunction(mainThread = true) public final MethodResult getStoredEnergy() { return MethodResult.of(me ? 1600.0 : 840000.0); }
        @LuaFunction(mainThread = true) public final MethodResult getEnergyCapacity() { return MethodResult.of(me ? 8000.0 : 1000000.0); }
        @LuaFunction(mainThread = true) public final MethodResult getEnergyUsage() { return MethodResult.of(me ? 42.5 : 310.0); }
        @LuaFunction(mainThread = true) public final MethodResult getAverageEnergyInput() { return MethodResult.of(me ? 60.0 : 0.0); }

        MethodResult chemicalCapacity() { return me ? MethodResult.of(null, "ADDON_NOT_LOADED_APP_MEKANISTICS") : MethodResult.of(64_000L); }

        private synchronized long used(Map<String, Long> stored) { return stored.values().stream().mapToLong(Long::longValue).sum(); }

        @LuaFunction(mainThread = true) public final MethodResult getUsedItemStorage() { return MethodResult.of(used(items)); }
        @LuaFunction(mainThread = true) public final MethodResult getAvailableItemStorage() { return MethodResult.of(2_000_000L - used(items)); }
        @LuaFunction(mainThread = true) public final MethodResult getUsedFluidStorage() { return MethodResult.of(used(fluids)); }
        @LuaFunction(mainThread = true) public final MethodResult getAvailableFluidStorage() { return MethodResult.of(256_000L - used(fluids)); }
        @LuaFunction(mainThread = true) public final MethodResult getUsedChemicalStorage() { return me ? MethodResult.of(null, "ADDON_NOT_LOADED_APP_MEKANISTICS") : MethodResult.of(used(chemicals)); }
        @LuaFunction(mainThread = true) public final MethodResult getAvailableChemicalStorage() { return me ? MethodResult.of(null, "ADDON_NOT_LOADED_APP_MEKANISTICS") : MethodResult.of(64_000L - used(chemicals)); }

        @LuaFunction(mainThread = true)
        public final synchronized MethodResult getCraftingCPUs() throws LuaException {
            if (!me) throw new LuaException("No such method getCraftingCPUs");
            var busy = jobs.stream().filter(job -> job.active() && job.stage >= 2).count();
            var cpus = new ArrayList<Object>();
            for (var i = 0; i < 4; i++) cpus.add(Map.of("name", "CPU " + (i + 1), "storage", 65536, "coProcessors", 2, "isBusy", i < busy, "selectionMode", "ANY"));
            return MethodResult.of(cpus);
        }
    }

    /** {@link StorageNet} with Advanced Peripherals 0.7's methods: {@code getTotal*Storage}, filter before inventory. */
    public static final class Network extends StorageNet {
        Network(boolean me) { super(me, false); }

        @Override public String getType() { return me ? "me_bridge" : "rs_bridge"; }

        @LuaFunction(mainThread = true) public final MethodResult getTotalItemStorage() { return MethodResult.of(2_000_000L); }
        @LuaFunction(mainThread = true) public final MethodResult getTotalFluidStorage() { return MethodResult.of(256_000L); }
        @LuaFunction(mainThread = true) public final MethodResult getTotalChemicalStorage() { return chemicalCapacity(); }

        @LuaFunction(mainThread = true)
        public final MethodResult exportItem(IComputerAccess computer, IArguments args) throws LuaException {
            return exportItemTo(computer, args.getTable(0), args.getString(1));
        }

        @LuaFunction(mainThread = true)
        public final MethodResult exportFluid(IComputerAccess computer, IArguments args) throws LuaException {
            return exportFluidTo(computer, args.getString(1));
        }
    }

    /**
     * {@link StorageNet} behind an ME Bridge with Advanced Peripherals 0.8's methods: {@code getMax*Storage},
     * inventory before filter, tags as a table of {@code true}, {@code nbt} for the fingerprint and
     * {@code bridgeId} on tasks.
     */
    public static final class NetworkV8 extends StorageNet {
        NetworkV8() { super(true, true); }

        @Override public String getType() { return "me_bridge"; }

        @LuaFunction(mainThread = true) public final MethodResult getMaxItemStorage() { return MethodResult.of(2_000_000L); }
        @LuaFunction(mainThread = true) public final MethodResult getMaxFluidStorage() { return MethodResult.of(256_000L); }
        @LuaFunction(mainThread = true) public final MethodResult getMaxChemicalStorage() { return chemicalCapacity(); }

        @LuaFunction(mainThread = true)
        public final MethodResult exportItem(IComputerAccess computer, String toName, Optional<Map<?, ?>> filter) {
            return exportItemTo(computer, filter.orElse(Map.of()), toName);
        }

        @LuaFunction(mainThread = true)
        public final MethodResult exportFluid(IComputerAccess computer, String toName, Optional<Map<?, ?>> filter) {
            return exportFluidTo(computer, toName);
        }
    }

    /**
     * Create's tables in a fixed text form for fakes to print: maps as {@code {key=value,...}} with
     * keys sorted, lists (maps keyed 1..n) as {@code [a,b]}, whole numbers without a decimal point.
     */
    static String show(Object value) {
        if (value instanceof Map<?, ?> map) {
            if (!map.isEmpty() && map.keySet().stream().allMatch(key -> key instanceof Number)) {
                var list = new ArrayList<String>();
                for (var i = 1; i <= map.size(); i++) list.add(show(map.get((double) i)));
                return "[" + String.join(",", list) + "]";
            }
            var entries = new TreeMap<String, String>();
            map.forEach((key, item) -> entries.put(String.valueOf(key), show(item)));
            var parts = new ArrayList<String>();
            entries.forEach((key, item) -> parts.add(key + "=" + item));
            return "{" + String.join(",", parts) + "}";
        }
        if (value instanceof List<?> list) return "[" + String.join(",", list.stream().map(HeadlessComputer::show).toList()) + "]";
        if (value instanceof Number number && number.doubleValue() == Math.rint(number.doubleValue())) return String.valueOf(number.longValue());
        return String.valueOf(value);
    }

    /** Create's {@code StringHelper.snakeCaseToCamelCase}. */
    static String camel(String text) {
        var builder = new StringBuilder(text.substring(0, 1).toUpperCase());
        for (var i = 1; i < text.length(); i++) {
            var j = text.indexOf('_', i);
            if (j == -1) { builder.append(text.substring(i)); break; }
            builder.append(text, i, j).append(text.substring(j + 1, j + 2).toUpperCase());
            i = j + 1;
        }
        return builder.toString();
    }

    /** Create's {@code StringHelper.camelCaseToSnakeCase}. */
    static String snake(String text) {
        var builder = new StringBuilder();
        for (var c : text.toCharArray()) {
            if (Character.isUpperCase(c)) builder.append('_').append(Character.toLowerCase(c));
            else builder.append(c);
        }
        if (!builder.isEmpty() && builder.charAt(0) == '_') builder.deleteCharAt(0);
        return builder.toString();
    }

    /** What Create's station does to the keys of a schedule it is given ({@code toNBTTag}), or gives back. */
    static Object rekey(Object value, boolean toCamel) {
        if (value instanceof Map<?, ?> map) {
            var isList = !map.isEmpty() && map.keySet().stream().allMatch(key -> key instanceof Number);
            var out = new LinkedHashMap<Object, Object>();
            map.forEach((key, item) -> {
                if (isList) { out.put(key, rekey(item, toCamel)); return; }
                var name = String.valueOf(key);
                var renamed = toCamel ? (name.equals("id") && map.containsKey("count") ? "id" : camel(name)) : snake(name);
                out.put(renamed, rekey(item, toCamel));
            });
            return out;
        }
        return value;
    }

    /** Create's Speedometer ({@code Create_Speedometer}), turning at 32 RPM. */
    public static final class Speedometer extends Fake {
        @Override public String getType() { return "Create_Speedometer"; }
        @LuaFunction public final float getSpeed() { return 32f; }
    }

    /** Create's Stressometer ({@code Create_Stressometer}): 128 of 2048 stress units in use. */
    public static final class Stressometer extends Fake {
        @Override public String getType() { return "Create_Stressometer"; }
        @LuaFunction public final float getStress() { return 128f; }
        @LuaFunction public final float getStressCapacity() { return 2048f; }
    }

    /** Create's Rotational Speed Controller ({@code Create_RotationSpeedController}). */
    public static final class SpeedController extends Fake {
        private volatile int speed = 16;
        @Override public String getType() { return "Create_RotationSpeedController"; }
        @LuaFunction(mainThread = true) public final void setTargetSpeed(int speed) { this.speed = speed; say("[speed_controller] " + speed); }
        @LuaFunction public final float getTargetSpeed() { return speed; }
    }

    /** Create's Sequenced Gearshift ({@code Create_SequencedGearshift}): each instruction runs for 300 ms of game time. */
    public static final class SequencedGearshift extends Fake {
        private long now;
        private long busyUntil;
        @Override public String getType() { return "Create_SequencedGearshift"; }
        @Override synchronized void tick(long gameMs) { now = gameMs; }
        private synchronized void run(String method, IArguments args) throws LuaException {
            var modifier = args.count() > 1 ? args.getInt(1) : 1;
            say("[gearshift] " + method + " " + Math.abs(args.getInt(0)) + " " + modifier);
            busyUntil = now + 300;
        }
        @LuaFunction(mainThread = true) public final void rotate(IArguments args) throws LuaException { run("rotate", args); }
        @LuaFunction(mainThread = true) public final void move(IArguments args) throws LuaException { run("move", args); }
        @LuaFunction public final synchronized boolean isRunning() { return now < busyUntil; }
    }

    /**
     * Create's Train Station ({@code Create_Station}) with the train {@code Express} stopped at it.
     * A schedule it is given is printed as Create stores it (CamelCase keys) and given back as
     * Create reads it out (snake_case). {@code disassemble} takes the train away.
     */
    public static final class Station extends Fake {
        private volatile String train = "Express";
        private volatile Object schedule;
        @Override public String getType() { return "Create_Station"; }

        private String trainOrThrow() throws LuaException {
            if (train == null) throw new LuaException("there is no train present");
            return train;
        }

        @LuaFunction public final String getStationName() { return "Central"; }
        @LuaFunction public final boolean isInAssemblyMode() { return false; }
        @LuaFunction public final boolean isTrainPresent() { return train != null; }
        @LuaFunction public final boolean isTrainImminent() { return false; }
        @LuaFunction public final boolean isTrainEnroute() { return false; }
        @LuaFunction public final String getTrainName() throws LuaException { return trainOrThrow(); }
        @LuaFunction public final boolean hasSchedule() throws LuaException { trainOrThrow(); return schedule != null; }
        @LuaFunction public final Object getSchedule() throws LuaException {
            trainOrThrow();
            if (schedule == null) throw new LuaException("train doesn't have a schedule");
            return rekey(schedule, false);
        }
        @LuaFunction(mainThread = true) public final void setSchedule(Map<?, ?> table) throws LuaException {
            trainOrThrow();
            schedule = rekey(table, true);
            say("[station] schedule " + show(schedule));
        }
        @LuaFunction(mainThread = true) public final void disassemble() throws LuaException { trainOrThrow(); train = null; }
        @LuaFunction(mainThread = true) public final void setTrainName(String name) throws LuaException { trainOrThrow(); train = name; }
        @LuaFunction public final MethodResult distanceTo(String filter) throws LuaException {
            trainOrThrow();
            if (filter.startsWith("Central")) return MethodResult.of(120.5, null);
            if (filter.equals("Island")) return MethodResult.of(null, "cannot-reach");
            return MethodResult.of(null, "no-target");
        }
    }

    /** Create's Train Signal ({@code Create_Signal}): green, an entry signal, {@code Express} in its section. */
    public static final class Signal extends Fake {
        private volatile boolean forced;
        @Override public String getType() { return "Create_Signal"; }
        @LuaFunction public final String getState() { return "GREEN"; }
        @LuaFunction public final boolean isForcedRed() { return forced; }
        @LuaFunction(mainThread = true) public final void setForcedRed(boolean forced) { this.forced = forced; }
        @LuaFunction public final String getSignalType() { return "ENTRY_SIGNAL"; }
        @LuaFunction public final Object listBlockingTrainNames() { return Map.of(1, "Express"); }
    }

    /**
     * Create's Display Link ({@code Create_DisplayLink}) onto a 4 by 16 display board. {@code update}
     * prints each line as {@code [display] |line|}.
     */
    public static final class DisplayLink extends Fake {
        private final List<StringBuilder> lines = new ArrayList<>();
        private int x;
        private int y;
        @Override public String getType() { return "Create_DisplayLink"; }

        @LuaFunction public final synchronized void setCursorPos(int x, int y) throws LuaException {
            if (x < 1 || y < 1) throw new LuaException("cursor position must be larger then 0");
            this.x = x - 1;
            this.y = y - 1;
        }
        @LuaFunction public final synchronized Object[] getCursorPos() { return new Object[] { x + 1, y + 1 }; }
        @LuaFunction(mainThread = true) public final Object[] getSize() { return new Object[] { 4, 16 }; }
        private synchronized void put(String text) {
            while (lines.size() <= y) lines.add(new StringBuilder());
            var line = lines.get(y);
            while (line.length() < x) line.append(' ');
            line.replace(x, Math.min(line.length(), x + text.length()), text);
            x += text.length();
        }
        @LuaFunction public final void write(String text) { put(text); }
        @LuaFunction public final void writeBytes(Map<?, ?> table) {
            var bytes = new byte[table.size()];
            for (var i = 0; i < bytes.length; i++) bytes[i] = (byte) (((Number) table.get((double) (i + 1))).intValue() & 0xff);
            put(new String(bytes, StandardCharsets.UTF_8));
        }
        @LuaFunction public final synchronized void clear() { lines.clear(); }
        @LuaFunction public final synchronized void clearLine() { if (y < lines.size()) lines.set(y, new StringBuilder()); }
        @LuaFunction(mainThread = true) public final synchronized void update() { for (var line : lines) say("[display] |" + line + "|"); }
    }

    /** Create's Nixie Tube ({@code Create_NixieTube}): prints what it is told to show. */
    public static final class NixieTube extends Fake {
        @Override public String getType() { return "Create_NixieTube"; }
        @LuaFunction(mainThread = true) public final void setText(IArguments args) throws LuaException {
            say("[nixie] text " + args.getString(0) + " " + args.optString(1, "-"));
        }
        @LuaFunction(mainThread = true) public final void setTextColour(String colour) { say("[nixie] colour " + colour); }
        @LuaFunction(mainThread = true) public final void setSignal(IArguments args) throws LuaException {
            say("[nixie] signal " + args.count() + " " + show(args.optTable(0).orElse(null)) + " " + show(args.optTable(1).orElse(null)));
        }
    }

    static Map<String, Object> item(String name, long count) {
        var item = new HashMap<String, Object>();
        item.put("name", name);
        item.put("count", count);
        return item;
    }

    static Map<String, Object> detailed(String name, long count, String displayName, String... tags) {
        var item = item(name, count);
        item.put("displayName", displayName);
        item.put("maxCount", 64);
        var tagMap = new HashMap<String, Boolean>();
        for (var tag : tags) tagMap.put(tag, true);
        item.put("tags", tagMap);
        return item;
    }

    /**
     * Create's Stock Ticker ({@code Create_StockTicker}) over 1000 iron ingots, 5000 cobblestone and 32
     * oak logs. A request prints {@code [stock] request <address> <filters>} and sends whatever
     * matches a filter's {@code name} exactly, up to its {@code _requestCount}.
     */
    public static final class StockTicker extends Fake {
        private static final List<Map<String, Object>> STOCK = List.of(
            detailed("minecraft:iron_ingot", 1000, "Iron Ingot", "c:ingots"),
            detailed("minecraft:cobblestone", 5000, "Cobblestone", "c:cobblestones"),
            detailed("minecraft:oak_log", 32, "Oak Log", "minecraft:logs"));
        @Override public String getType() { return "Create_StockTicker"; }
        private static Map<Integer, Object> listOf(boolean detailed) {
            var result = new HashMap<Integer, Object>();
            for (var i = 0; i < STOCK.size(); i++) {
                var entry = STOCK.get(i);
                result.put(i + 1, detailed ? entry : item((String) entry.get("name"), (Long) entry.get("count")));
            }
            return result;
        }
        @LuaFunction(mainThread = true) public final Object stock(Optional<Boolean> detailed) { return listOf(detailed.orElse(false)); }
        @LuaFunction(mainThread = true) public final Object getStockItemDetail(int slot) throws LuaException {
            if (slot < 1 || slot > STOCK.size()) throw new LuaException("Slot " + slot + " out of range");
            return STOCK.get(slot - 1);
        }
        @LuaFunction(mainThread = true) public final long requestFiltered(String address, IArguments args) throws LuaException {
            var filters = new ArrayList<String>();
            long sent = 0;
            for (var i = 1; i < args.count(); i++) {
                var filter = args.getTable(i);
                filters.add(show(filter));
                var limit = filter.get("_requestCount") instanceof Number n ? n.longValue() : Long.MAX_VALUE;
                for (var entry : STOCK) {
                    if (entry.get("name").equals(filter.get("name"))) sent += Math.min(limit, (Long) entry.get("count"));
                }
            }
            say("[stock] request " + address + " " + String.join(" ", filters));
            return sent;
        }
        @LuaFunction(mainThread = true) public final Object list() { return Map.of(1, item("minecraft:emerald", 3)); }
        @LuaFunction(mainThread = true) public final Object getItemDetail(int slot) { return slot == 1 ? detailed("minecraft:emerald", 3, "Emerald") : null; }
    }

    /** A package, as Create's {@code PackageLuaObject} gives it to Lua: an object with methods. */
    public static final class Box {
        private final Packager packager;
        private volatile String address;

        Box(Packager packager, String address) {
            this.packager = packager;
            this.address = address;
        }

        @LuaFunction public final boolean isEditable() { return packager.held == this; }
        @LuaFunction public final String getAddress() { return address; }
        @LuaFunction public final void setAddress(String address) throws LuaException {
            if (!isEditable()) throw new LuaException("Package is not editable");
            this.address = address;
        }
        @LuaFunction public final Object list() { return Map.of(1, item("minecraft:iron_ingot", 16)); }
        @LuaFunction public final Object getItemDetail(int slot) { return slot == 1 ? detailed("minecraft:iron_ingot", 16, "Iron Ingot") : null; }
        @LuaFunction public final Object getOrderData() { return new Order(); }
    }

    /** A package's order, as Create's {@code PackageOrderLuaObject} gives it. */
    public static final class Order {
        @LuaFunction public final int getOrderID() { return 7; }
        @LuaFunction public final int getIndex() { return 1; }
        @LuaFunction public final boolean isFinal() { return true; }
        @LuaFunction public final int getLinkIndex() { return 1; }
        @LuaFunction public final boolean isFinalLink() { return true; }
        @LuaFunction public final Object list() { return Map.of(1, item("minecraft:iron_ingot", 16)); }
        @LuaFunction public final Object getCrafts() {
            return Map.of(1, Map.of("count", 2, "recipe", Map.of(1, "minecraft:iron_ingot", 5, "minecraft:stick")));
        }
    }

    /**
     * Create's Packager ({@code Create_Packager}). {@code makePackage} boxes 16 iron ingots addressed
     * to {@code Home} and queues {@code package_created}; the box leaves 500 ms of game time later.
     */
    public static final class Packager extends Fake {
        volatile Box held;
        private long now;
        private long leavesAt;
        private volatile String address = "Home";
        @Override public String getType() { return "Create_Packager"; }
        @Override synchronized void tick(long gameMs) {
            now = gameMs;
            if (held != null && now >= leavesAt) held = null;
        }
        @LuaFunction(mainThread = true) public final synchronized boolean makePackage() {
            if (held != null) return false;
            held = new Box(this, address);
            leavesAt = now + 500;
            queueOwn("package_created", held);
            return true;
        }
        @LuaFunction(mainThread = true) public final Object getPackage() { return held; }
        @LuaFunction(mainThread = true) public final String getAddress() { return address; }
        @LuaFunction(mainThread = true) public final void setAddress(Optional<String> address) { this.address = address.orElse("Home"); }
        @LuaFunction(mainThread = true) public final Object list() { return Map.of(1, item("minecraft:iron_ingot", 64)); }
        @LuaFunction(mainThread = true) public final Object getItemDetail(int slot) { return null; }
    }

    /** Create's Redstone Requester ({@code Create_RedstoneRequester}): prints each request it is given. */
    public static final class RedstoneRequester extends Fake {
        private volatile String config = "allow_partial";
        private volatile String address = "";
        @Override public String getType() { return "Create_RedstoneRequester"; }
        private static String slots(IArguments args, int from) throws LuaException {
            var parts = new ArrayList<String>();
            for (var i = from; i < from + 9; i++) {
                var arg = args.get(i);
                parts.add(arg instanceof Map<?, ?> map ? map.get("name") + "*" + show(map.get("count")) : arg == null ? "-" : "?" + arg);
            }
            return String.join(",", parts);
        }
        @LuaFunction(mainThread = true) public final void request() { say("[requester] request " + address); }
        @LuaFunction(mainThread = true) public final void setRequest(IArguments args) throws LuaException { say("[requester] set " + args.count() + " " + slots(args, 0)); }
        @LuaFunction(mainThread = true) public final void setCraftingRequest(IArguments args) throws LuaException {
            say("[requester] craft " + args.getInt(0) + " " + slots(args, 1));
        }
        @LuaFunction(mainThread = true) public final Object getRequest() { return Map.of(1, item("minecraft:iron_ingot", 4), 3, item("minecraft:stick", 2)); }
        @LuaFunction(mainThread = true) public final String getConfiguration() { return config; }
        @LuaFunction(mainThread = true) public final void setConfiguration(String config) { this.config = config; }
        @LuaFunction(mainThread = true) public final String getAddress() { return address; }
        @LuaFunction(mainThread = true) public final void setAddress(String address) { this.address = address; }
    }

    /**
     * Create: Tweaked Controllers' lectern controller ({@code tweaked_controller}). Counting from the
     * first {@code setFullPrecision} call: Steve takes it at 300 ms of game time (queueing
     * {@code controller_start_using} with his UUID, and no attachment name, as the mod does), holds
     * button 1 and pushes the left stick halfway until 600 ms, and leaves at 900 ms. The left stick's
     * Y axis drifts at 0.02 throughout.
     */
    public static final class TweakedController extends Fake {
        private static final String STEVE = "00000000-0000-0000-0000-000000000001";
        private long now;
        private long startedAt = -1;
        private boolean using;
        private volatile boolean fullPrecision;
        @Override public String getType() { return "tweaked_controller"; }
        @Override synchronized void tick(long gameMs) {
            now = gameMs;
            if (startedAt < 0) return;
            var shouldUse = now >= startedAt + 300 && now < startedAt + 900;
            if (shouldUse == using) return;
            using = shouldUse;
            for (var computer : computers) computer.queueEvent(using ? "controller_start_using" : "controller_stop_using", STEVE);
        }
        private synchronized boolean active() { return startedAt >= 0 && now >= startedAt + 300 && now < startedAt + 600; }
        @LuaFunction public final synchronized boolean hasUser() { return using; }
        @LuaFunction public final synchronized String getUserUUID() { return using ? STEVE : null; }
        @LuaFunction public final boolean getButton(int index) throws LuaException {
            if (index < 1 || index > 15) throw new LuaException("Index out of range : [1,15]");
            return index == 1 && active();
        }
        @LuaFunction public final float getAxis(int index) throws LuaException {
            if (index < 1 || index > 6) throw new LuaException("Index out of range : [1,6]");
            if (index == 1 && active()) return 0.5f;
            return index == 2 ? 0.02f : 0f;
        }
        @LuaFunction public final synchronized void setFullPrecision(boolean value) {
            fullPrecision = value;
            if (startedAt < 0) startedAt = now;
            say("[controller] full precision " + value);
        }
        @LuaFunction public final boolean isFullPrecision() { return fullPrecision; }
    }

    private record Detach(long at, ComputerSide side) {}

    public static void main(String[] argv) throws Exception {
        System.setOut(new java.io.PrintStream(new java.io.FileOutputStream(java.io.FileDescriptor.out), true, StandardCharsets.UTF_8));
        var options = new HashMap<String, String>();
        for (var i = 0; i < argv.length; i++) {
            var key = argv[i].replaceFirst("^--", "");
            var flag = i + 1 >= argv.length || argv[i + 1].startsWith("--");
            options.put(key, flag ? "true" : argv[++i]);
        }

        var coreJar = new File(options.get("core"));
        var seconds = Double.parseDouble(options.getOrDefault("seconds", "10"));
        var tickMs = Long.parseLong(options.getOrDefault("tick-ms", "50"));
        var ready = options.get("ready");
        var until = options.get("until");
        var events = options.containsKey("events") ? readEvents(Path.of(options.get("events"))) : List.<ScheduledEvent>of();
        var detaches = options.containsKey("detach") ? readDetaches(options.get("detach")) : List.<Detach>of();

        var root = Files.createTempDirectory("cc-headless");
        Files.copy(Path.of(options.get("program")), root.resolve("program.lua"));
        Files.writeString(root.resolve("startup.lua"), STARTUP);
        if (options.containsKey("files")) {
            var from = Path.of(options.get("files"));
            try (var walk = Files.walk(from)) {
                for (var file : walk.filter(Files::isRegularFile).toList()) {
                    var to = root.resolve(from.relativize(file).toString());
                    Files.createDirectories(to.getParent());
                    Files.copy(file, to);
                }
            }
        }

        var rom = new JarMount(coreJar, "data/computercraft/lua/rom");
        var global = new GlobalEnvironment() {
            @Override public String getHostString() { return "ComputerCraft (headless)"; }
            @Override public String getUserAgent() { return "computercraft"; }
            @Override public Mount getRomMount() { return rom; }
            @Override public InputStream getLuaBios() {
                return HeadlessComputer.class.getClassLoader().getResourceAsStream("data/computercraft/lua/bios.lua");
            }
        };
        var environment = new ComputerEnvironment() {
            @Override public int getDay() { return 0; }
            @Override public double getTimeOfDay() { return 6; }
            @Override public MetricsObserver getMetrics() { return MetricsObserver.discard(); }
            @Override public WritableMount createRootMount() { return new WritableFileMount(root.toFile(), 1_000_000); }
        };

        var mainThread = new MainThread();
        var builder = ComputerContext.builder(global).computerThreads(1).mainThreadScheduler(mainThread);
        var context = options.containsKey("http")
            ? builder.http(new NettyHttp(options.get("http").equals("game") ? NettyHttp.DEFAULT_CONFIG : NettyHttp.LOCAL_NETWORK_CONFIG)).build()
            : builder.disableHttp().build();
        var terminal = new Terminal(51, 19, true);
        var computer = new Computer(context, environment, terminal, 0);
        var peripherals = options.containsKey("peripherals");
        var size = options.getOrDefault("monitor-size", "39x12").split("x");
        var createSides = peripherals && options.get("peripherals").startsWith("create");
        var monitor = (options.containsKey("monitor") || peripherals) && !createSides ? new Monitor(Integer.parseInt(size[0]), Integer.parseInt(size[1])) : null;
        var fakes = new ArrayList<Fake>();
        if (monitor != null) computer.getEnvironment().setPeripheral(ComputerSide.TOP, monitor);
        if (peripherals) {
            var sides = switch (options.get("peripherals")) {
                case "more" -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new Printer(), ComputerSide.RIGHT, new CommandBlock(),
                    ComputerSide.BACK, new Neighbour(), ComputerSide.BOTTOM, new FluidTank(), ComputerSide.FRONT, new EnergyCell());
                case "ap" -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new ChatBox(), ComputerSide.RIGHT, new PlayerDetector(),
                    ComputerSide.BACK, new EnvironmentDetector(), ComputerSide.BOTTOM, new GeoScanner(), ComputerSide.FRONT, new MeBridge());
                case "brain", "brain-rs" -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new ChatBox(), ComputerSide.RIGHT, new Bin(),
                    ComputerSide.BACK, new PlayerDetector(), ComputerSide.FRONT, new Network(options.get("peripherals").equals("brain")),
                    ComputerSide.BOTTOM, new ClaimLink());
                case "brain-ap08" -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new ChatBoxV8(), ComputerSide.RIGHT, new Bin(),
                    ComputerSide.BACK, new PlayerDetectorV8(), ComputerSide.FRONT, new NetworkV8(), ComputerSide.BOTTOM, new ClaimLink());
                case "create" -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new Speedometer(), ComputerSide.RIGHT, new Stressometer(),
                    ComputerSide.BACK, new SpeedController(), ComputerSide.BOTTOM, new SequencedGearshift(), ComputerSide.FRONT, new Station(),
                    ComputerSide.TOP, new Signal());
                case "create-logistics" -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new DisplayLink(), ComputerSide.RIGHT, new StockTicker(),
                    ComputerSide.BACK, new Packager(), ComputerSide.BOTTOM, new RedstoneRequester(), ComputerSide.FRONT, new TweakedController(),
                    ComputerSide.TOP, new NixieTube());
                case "cceffect" -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new StatsReader(), ComputerSide.RIGHT, new ClaimLink());
                case "automata" -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new Compass(), ComputerSide.RIGHT, new WeakAutomata(),
                    ComputerSide.BACK, new EndAutomata(), ComputerSide.BOTTOM, new HusbandryAutomata(), ComputerSide.FRONT, new Chunky());
                default -> Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new Chest(), ComputerSide.RIGHT, new Modem(), ComputerSide.BACK, new Speaker(),
                    ComputerSide.BOTTOM, new Relay(), ComputerSide.FRONT, new Drive());
            };
            sides.forEach((side, fake) -> {
                computer.getEnvironment().setPeripheral(side, fake);
                fakes.add(fake);
            });
        }

        var start = System.nanoTime();
        var gameMs = 0L;
        var nextEvent = 0;
        var nextDetach = 0;
        var eventsFrom = ready == null ? 0L : -1L;
        var started = false;
        var ending = "timed out";
        var screen = snapshot(terminal);
        var monitorScreen = monitor == null ? null : snapshot(monitor.getTerminal());

        computer.turnOn();

        while ((System.nanoTime() - start) / 1_000_000 <= seconds * 1000) {
            while (eventsFrom >= 0 && nextEvent < events.size() && eventsFrom + events.get(nextEvent).at() <= gameMs) {
                var event = events.get(nextEvent++);
                computer.queueEvent(event.name(), event.args());
            }
            while (eventsFrom >= 0 && nextDetach < detaches.size() && eventsFrom + detaches.get(nextDetach).at() <= gameMs) {
                computer.getEnvironment().setPeripheral(detaches.get(nextDetach++).side(), null);
            }

            for (var fake : fakes) fake.tick(gameMs);
            mainThread.tick();
            computer.tick();
            gameMs += 50;

            if (computer.isOn()) {
                started = true;
                screen = snapshot(terminal);
                if (monitor != null) monitorScreen = snapshot(monitor.getTerminal());
                if (eventsFrom < 0 && shows(ready, screen, monitorScreen)) eventsFrom = gameMs;
                if (until != null && shows(until, screen, monitorScreen)) {
                    ending = "done";
                    break;
                }
            } else if (started) {
                ending = "shut down";
                break;
            }

            Thread.sleep(tickMs);
        }

        var elapsed = (System.nanoTime() - start) / 1_000_000;
        printScreen("computer", screen);
        if (monitorScreen != null) printScreen("monitor", monitorScreen);

        var trace = root.resolve("trace.txt");
        if (Files.exists(trace)) System.out.print(Files.readString(trace));
        System.out.printf("[headless] %s after %d ms (%d ms of game time)%n", ending, elapsed, gameMs);

        System.out.flush();
        Runtime.getRuntime().halt(0);
    }

    private static List<ScheduledEvent> readEvents(Path file) throws IOException {
        var events = new ArrayList<ScheduledEvent>();

        for (var line : Files.readAllLines(file)) {
            var parts = line.split("\t");
            if (parts.length < 2) continue;

            var args = new Object[parts.length - 2];
            for (var i = 2; i < parts.length; i++) {
                var value = parts[i].substring(2);
                args[i - 2] = switch (parts[i].charAt(0)) {
                    case 'n' -> Double.parseDouble(value);
                    case 'b' -> Boolean.parseBoolean(value);
                    default -> value;
                };
            }

            events.add(new ScheduledEvent(Long.parseLong(parts[0]), parts[1], args));
        }

        events.sort((a, b) -> Long.compare(a.at(), b.at()));
        return events;
    }

    private static List<Detach> readDetaches(String spec) {
        var detaches = new ArrayList<Detach>();
        for (var part : spec.split(",")) {
            var at = part.split("@");
            detaches.add(new Detach(Long.parseLong(at[1]), ComputerSide.valueOfInsensitive(at[0])));
        }
        detaches.sort((a, b) -> Long.compare(a.at(), b.at()));
        return detaches;
    }

    private static List<String> snapshot(Terminal terminal) {
        var lines = new ArrayList<String>();
        for (var y = 0; y < terminal.getHeight(); y++) lines.add(terminal.getLine(y).toString());
        return lines;
    }

    private static boolean shows(String text, List<String> screen, List<String> monitorScreen) {
        return screen.stream().anyMatch(line -> line.contains(text))
            || (monitorScreen != null && monitorScreen.stream().anyMatch(line -> line.contains(text)))
            || said.stream().anyMatch(line -> line.contains(text));
    }

    private static void printScreen(String name, List<String> screen) {
        var width = screen.isEmpty() ? 0 : screen.get(0).length();
        System.out.println("+-- " + name + " " + "-".repeat(Math.max(0, width - name.length() - 4)) + "+");
        for (var line : screen) System.out.println("|" + line + "|");
        System.out.println("+" + "-".repeat(width) + "+");
    }

    private HeadlessComputer() {}
}
