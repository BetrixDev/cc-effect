import dan200.computercraft.api.filesystem.Mount;
import dan200.computercraft.api.filesystem.WritableMount;
import dan200.computercraft.api.lua.LuaFunction;
import dan200.computercraft.api.peripheral.IPeripheral;
import dan200.computercraft.core.ComputerContext;
import dan200.computercraft.core.apis.TermMethods;
import dan200.computercraft.core.apis.http.NettyHttp;
import dan200.computercraft.core.computer.Computer;
import dan200.computercraft.core.computer.ComputerEnvironment;
import dan200.computercraft.core.computer.ComputerSide;
import dan200.computercraft.core.computer.GlobalEnvironment;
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
import java.util.List;

/**
 * Runs a Lua program on a real CC: Tweaked computer without Minecraft: CC's own core library, BIOS,
 * ROM and CraftOS shell on Cobalt, with CC's yield timeout and a 1 MB disk. The program runs through
 * the shell from {@code startup.lua}, and the computer shuts down when it returns.
 *
 * <p>Options: {@code --core <jar> --program <lua> [--seconds 10] [--tick-ms 50] [--events <file>]
 * [--monitor] [--http [game]] [--ready <text>] [--until <text>]}. Game ticks are driven every {@code tick-ms} of real time (50 in game), so a smaller
 * value runs timers faster; the yield timeout stays in real time. Each line of the events file is
 * {@code <ms>\t<name>[\t<s:text|n:number|b:boolean>]...}, queued at that many ms of game time.
 * {@code --monitor} attaches an advanced 39x12 monitor on top; {@code --http} enables the HTTP and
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

    /** An advanced monitor: the terminal API plus text scale, over its own terminal. */
    public static final class Monitor extends TermMethods implements IPeripheral {
        private final Terminal terminal = new Terminal(39, 12, true);
        private double scale = 1;

        @Override public Terminal getTerminal() { return terminal; }
        @Override public String getType() { return "monitor"; }
        @Override public boolean equals(IPeripheral other) { return other == this; }

        @LuaFunction
        public void setTextScale(double scale) {
            this.scale = scale;
            terminal.resize((int) Math.max(1, Math.round(39 / scale)), (int) Math.max(1, Math.round(12 / scale)));
        }

        @LuaFunction
        public double getTextScale() { return scale; }
    }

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

        var builder = ComputerContext.builder(global).computerThreads(1);
        var context = options.containsKey("http")
            ? builder.http(new NettyHttp(options.get("http").equals("game") ? NettyHttp.DEFAULT_CONFIG : NettyHttp.LOCAL_NETWORK_CONFIG)).build()
            : builder.disableHttp().build();
        var terminal = new Terminal(51, 19, true);
        var computer = new Computer(context, environment, terminal, 0);
        var monitor = options.containsKey("monitor") ? new Monitor() : null;
        if (monitor != null) computer.getEnvironment().setPeripheral(ComputerSide.TOP, monitor);

        var start = System.nanoTime();
        var gameMs = 0L;
        var nextEvent = 0;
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
