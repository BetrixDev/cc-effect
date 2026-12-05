import org.squiddev.cobalt.*;
import org.squiddev.cobalt.compiler.LoadState;
import org.squiddev.cobalt.function.*;
import org.squiddev.cobalt.lib.CoreLibraries;
import java.io.*;
import java.nio.file.*;

/**
 * Runs a program on Cobalt (CC: Tweaked's VM) under ccbios.lua, a stand-in for CC's bios and event queue.
 * usage: Runner ccbios.lua program.lua [events.lua]
 */
public class Runner {
  private static LuaClosure load(LuaState state, String file) throws Exception {
    long t0 = System.nanoTime();
    byte[] src = Files.readAllBytes(Path.of(file));
    LuaClosure fn = LoadState.load(state, new ByteArrayInputStream(src), "@" + Path.of(file).getFileName(), state.globals());
    System.err.printf("[cobalt] compiled %s (%d KB) in %d ms%n", Path.of(file).getFileName(), src.length / 1024, (System.nanoTime() - t0) / 1_000_000);
    return fn;
  }

  public static void main(String[] args) throws Exception {
    LuaState state = LuaState.builder().build();
    CoreLibraries.debugGlobals(state);
    LuaTable g = state.globals();
    g.rawset("print", LibFunction.createV((s, a) -> {
      StringBuilder sb = new StringBuilder();
      for (int i = 1; i <= a.count(); i++) {
        if (i > 1) sb.append('\t');
        LuaValue v = a.arg(i);
        sb.append(v.isNil() ? "nil" : (v instanceof LuaString || v instanceof LuaNumber || v instanceof LuaBoolean) ? v.toString() : v.typeName() + ": 0x" + Integer.toHexString(System.identityHashCode(v)));
      }
      System.out.println(sb);
      return Constants.NONE;
    }));
    g.rawset("__nanoTime", LibFunction.createV((s, a) -> ValueFactory.valueOf(System.nanoTime() / 1e6)));
    g.rawset("__heapKB", LibFunction.createV((s, a) -> {
      Runtime r = Runtime.getRuntime();
      System.gc();
      return ValueFactory.valueOf((r.totalMemory() - r.freeMemory()) / 1024.0);
    }));

    try {
      LuaValue driver = LuaThread.runMain(state, load(state, args[0])).first();
      LuaClosure program = load(state, args[1]);
      LuaValue events = args.length > 2 ? LuaThread.runMain(state, load(state, args[2])).first() : Constants.NIL;
      long t0 = System.nanoTime();
      LuaThread.runMain(state, (LuaFunction) driver, ValueFactory.varargsOf(program, events));
      System.err.printf("[cobalt] ran in %d ms (wall)%n", (System.nanoTime() - t0) / 1_000_000);
    } catch (LuaError e) {
      System.out.println("LUA ERROR: " + e.getMessage());
      System.exit(1);
    }
  }
}
