import dan200.computercraft.api.filesystem.Mount;
import dan200.computercraft.api.filesystem.WritableMount;
import dan200.computercraft.api.lua.IArguments;
import dan200.computercraft.api.lua.LuaException;
import dan200.computercraft.api.lua.LuaFunction;
import dan200.computercraft.api.lua.LuaTable;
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
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Runs a Lua program on a real CC: Tweaked computer without Minecraft: CC's own core library, BIOS,
 * ROM and CraftOS shell on Cobalt, with CC's yield timeout and a 1 MB disk. The program runs through
 * the shell from {@code startup.lua}, and the computer shuts down when it returns.
 *
 * <p>Options: {@code --core <jar> --program <lua> [--seconds 10] [--tick-ms 50] [--events <file>]
 * [--monitor | --peripherals [more]] [--detach <side>@<ms>,...] [--http [game]] [--ready <text>] [--until <text>]}. Game ticks are driven every {@code tick-ms} of real time (50 in game), so a smaller
 * value runs timers faster; the yield timeout stays in real time. Each line of the events file is
 * {@code <ms>\t<name>[\t<s:text|n:number|b:boolean>]...}, queued at that many ms of game time.
 * {@code --monitor} attaches an advanced 39x12 monitor on top; {@code --peripherals} attaches it plus
 * fakes on the other sides: a chest (left), a loopback modem (right), a speaker (back), a redstone
 * relay (bottom) and a disk drive (front); {@code --peripherals more} attaches a printer (left), a
 * command block (right), a neighbouring computer (back), a fluid tank (bottom) and an energy cell
 * (front) instead. {@code --detach} removes the peripheral on a side at that
 * many ms of game time (counted like events). Main-thread methods run on a main thread ticked with
 * the game, as in Minecraft. {@code --http} enables the HTTP and
 * websocket APIs, allowed to reach the local network; {@code --http game} uses the game's default
 * rules instead (public addresses only). With {@code --ready}, event times count from the tick the
 * text first shows on the screen or monitor (so a program that is slow to start misses none);
 * {@code --until} ends the run ({@code done}) once its text shows.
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
        private final Terminal terminal = new Terminal(39, 12, true);
        private final List<IComputerAccess> computers = new CopyOnWriteArrayList<>();
        private double scale = 1;

        @Override public Terminal getTerminal() { return terminal; }
        @Override public String getType() { return "monitor"; }
        @Override public boolean equals(IPeripheral other) { return other == this; }
        @Override public void attach(IComputerAccess computer) { computers.add(computer); }
        @Override public void detach(IComputerAccess computer) { computers.remove(computer); }

        @LuaFunction
        public void setTextScale(double scale) {
            this.scale = scale;
            var width = (int) Math.max(1, Math.round(39 / scale));
            var height = (int) Math.max(1, Math.round(12 / scale));
            if (width == terminal.getWidth() && height == terminal.getHeight()) return;
            terminal.resize(width, height);
            for (var computer : computers) computer.queueEvent("monitor_resize", computer.getAttachmentName());
        }

        @LuaFunction
        public double getTextScale() { return scale; }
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

    private record Detach(long at, ComputerSide side) {}

    public static void main(String[] argv) throws Exception {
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
        var monitor = options.containsKey("monitor") || peripherals ? new Monitor() : null;
        var fakes = new ArrayList<Fake>();
        if (monitor != null) computer.getEnvironment().setPeripheral(ComputerSide.TOP, monitor);
        if (peripherals) {
            var sides = options.get("peripherals").equals("more")
                ? Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new Printer(), ComputerSide.RIGHT, new CommandBlock(),
                    ComputerSide.BACK, new Neighbour(), ComputerSide.BOTTOM, new FluidTank(), ComputerSide.FRONT, new EnergyCell())
                : Map.<ComputerSide, Fake>of(ComputerSide.LEFT, new Chest(), ComputerSide.RIGHT, new Modem(), ComputerSide.BACK, new Speaker(),
                    ComputerSide.BOTTOM, new Relay(), ComputerSide.FRONT, new Drive());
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
            || (monitorScreen != null && monitorScreen.stream().anyMatch(line -> line.contains(text)));
    }

    private static void printScreen(String name, List<String> screen) {
        var width = screen.isEmpty() ? 0 : screen.get(0).length();
        System.out.println("+-- " + name + " " + "-".repeat(Math.max(0, width - name.length() - 4)) + "+");
        for (var line : screen) System.out.println("|" + line + "|");
        System.out.println("+" + "-".repeat(width) + "+");
    }

    private HeadlessComputer() {}
}
