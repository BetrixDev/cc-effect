import org.squiddev.cobalt.*;
import org.squiddev.cobalt.compiler.LoadState;
import org.squiddev.cobalt.function.*;
import org.squiddev.cobalt.lib.CoreLibraries;
import java.io.*;
import java.nio.file.*;

/** Runs Lua files in Cobalt (CC: Tweaked's VM) with a tiny stand-in for CC's bios globals. */
public class Runner {
  public static void main(String[] args) throws Exception {
    LuaState state = LuaState.builder().build();
    CoreLibraries.debugGlobals(state);
    LuaTable g = state.globals();
    g.rawset("print", LibFunction.createV((s, a) -> {
      StringBuilder sb = new StringBuilder();
      for (int i = 1; i <= a.count(); i++) { if (i > 1) sb.append('\t'); LuaValue v = a.arg(i); sb.append(v.isNil() ? "nil" : (v instanceof LuaString || v instanceof LuaNumber || v instanceof LuaBoolean) ? v.toString() : v.typeName() + ": 0x" + Integer.toHexString(System.identityHashCode(v))); }
      System.out.println(sb);
      return Constants.NONE;
    }));
    g.rawset("__nanoTime", LibFunction.createV((s, a) -> ValueFactory.valueOf(System.nanoTime() / 1e6)));
    g.rawset("__heapKB", LibFunction.createV((s, a) -> { Runtime r = Runtime.getRuntime(); System.gc(); return ValueFactory.valueOf((r.totalMemory() - r.freeMemory()) / 1024.0); }));
    for (String file : args) {
      long t0 = System.nanoTime();
      byte[] src = Files.readAllBytes(Path.of(file));
      LuaClosure fn = LoadState.load(state, new ByteArrayInputStream(src), "@" + Path.of(file).getFileName(), g);
      long t1 = System.nanoTime();
      System.err.printf("[cobalt] compiled %s (%d KB) in %d ms%n", file, src.length / 1024, (t1 - t0) / 1_000_000);
      try { LuaThread.runMain(state, fn); }
      catch (LuaError e) { System.out.println("LUA ERROR: " + e.getMessage()); }
      System.err.printf("[cobalt] ran %s in %d ms%n", file, (System.nanoTime() - t1) / 1_000_000);
    }
  }
}
