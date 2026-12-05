import { CC } from "./screens";
import type { TermLine } from "./screens";
import type { StationId } from "./stations";
import type { World } from "./world";

/** A promise that settles when an anime.js animation (or any thenable) completes. */
export const finished = (anim: { then: (cb: () => void) => void }) =>
  new Promise<void>((resolve) => {
    anim.then(() => {
      resolve();
    });
  });

const ABORTED = new Error("scene stopped");

/** A cancellable scene sequence. Pauses are real time, so a scene keeps its pace. */
export class Run {
  private aborted = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  /** Throw if the run was stopped; {@link ignoreAbort} swallows it. */
  check() {
    if (this.aborted) {
      throw ABORTED;
    }
  }

  /** Wait in real time, then stop here if the run was stopped meanwhile. */
  wait(ms: number) {
    return new Promise<void>((resolve) => {
      const t = setTimeout(() => {
        this.timers.delete(t);

        resolve();
      }, ms);

      this.timers.add(t);
    }).then(() => this.check());
  }

  /** Await an animation, then stop here if the run was stopped meanwhile. */
  async step(p: Promise<void>) {
    await p;

    this.check();
  }

  /** Stop the run at its next wait or step. */
  stop() {
    this.aborted = true;

    for (const t of this.timers) {
      clearTimeout(t);
    }
  }
}

/** A `catch` handler that ignores a stopped run and rethrows anything else. */
export const ignoreAbort = (e: unknown) => {
  if (e !== ABORTED) {
    throw e;
  }
};

const pad = (n: number) => String(n).padStart(2, "0");

const clockNow = () => {
  const d = new Date();

  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const logLine = (msg: string): TermLine => [
  { text: `${clockNow()} `, color: CC.lightGrey },
  { text: "INFO ", color: CC.lightBlue },
  { text: msg },
];

type Program = (run: Run, world: World) => Promise<void>;

const runHello: Program = async (run, world) => {
  const term = world.terminals.code;

  for (;;) {
    term.set([[{ text: "CraftOS 1.9", color: CC.yellow }], "> main"]);

    await run.wait(1900);

    term.clear();

    await run.wait(550);

    term.print("Hello from Effect!", CC.yellow);

    for (let tick = 1; tick <= 3; tick++) {
      await run.wait(1000);

      term.print(logLine(`tick ${tick}`));
    }

    await run.wait(400);

    term.print("> ");

    await run.wait(2800);

    await run.step(world.flicker("code"));
  }
};

const runDashboard: Program = async (run, world) => {
  const d = world.dash;
  let untilTick = 1000;

  for (let tick = 1; ; tick++) {
    await run.wait(untilTick);

    untilTick = 1000;

    d.uptime += 1;
    d.storage = Math.min(100, Math.max(0, d.storage + (d.generator ? 3 : -4)));

    world.dashboard.draw(d);

    if (tick % 4 === 0) {
      await run.wait(350);

      void world.touch();

      await run.wait(150);

      d.generator = !d.generator;

      world.dashboard.draw(d);

      untilTick = 500;
    }
  }
};

const STOCK: Array<[item: string, count: number, rate: number]> = [
  ["cobblestone", 2304, 64],
  ["oak log", 512, 16],
  ["iron ingot", 189, 8],
  ["redstone", 97, 12],
  ["diamond", 12, 1],
];

const drawBoard = (world: World) => {
  const term = world.terminals.peripherals;

  const rows = STOCK.toSorted(([, a], [, b]) => b - a).map(([item, count]) => {
    const amount = String(count);

    return item.slice(0, term.cols - amount.length - 1).padEnd(term.cols - amount.length) + amount;
  });

  term.set([[{ text: "Storage: 3 inventories", color: CC.yellow }], ...rows]);
};

const runStorage: Program = async (run, world) => {
  for (;;) {
    await run.step(world.scanChests());

    for (const row of STOCK) {
      row[1] += Math.round(Math.random() * row[2]);
    }

    drawBoard(world);

    world.terminals.me.set(["> advanced-peripherals", chat("Steve", "!stock iron_ingot")]);

    await run.wait(5000);
  }
};

const chat = (player: string, message: string): TermLine => [
  { text: `<${player}> `, color: CC.lightGrey },
  { text: message },
];

const reply = (text: string, color: string): TermLine => [
  { text: "[ME] ", color: CC.lightBlue },
  { text, color },
];

const CRAFT_EVENTS = ["CALCULATION_STARTED", "CRAFTING_STARTED", "JOB_DONE"];

const runMe: Program = async (run, world) => {
  const term = world.terminals.me;
  let iron = 1284;
  let job = 7;

  for (;;) {
    term.set(["> advanced-peripherals"]);

    await run.wait(1200);

    term.print(chat("Steve", "!stock iron_ingot"));

    await run.step(world.me.query());

    term.print(reply(`Iron Ingot: ${iron}`, CC.green));

    await run.wait(1800);

    term.print(chat("Steve", "!craft piston 16"));

    await run.step(world.me.query());

    term.print(reply(`job ${job}: 16x piston`, CC.yellow));

    for (const [i, event] of CRAFT_EVENTS.entries()) {
      if (i === CRAFT_EVENTS.length - 1) {
        await run.step(world.me.craft(1700));
      } else {
        await run.wait(700);
      }

      term.print(`  ${event}`, CC.orange);
    }

    await run.wait(300);

    term.print(reply("Crafted 16x piston", CC.green));

    iron -= 16 + Math.round(Math.random() * 8);

    job += 1;

    await run.wait(3500);
  }
};

const LISTED: Array<[string, number]> = [
  ["oak_log", 64],
  ["cobblestone", 64],
  ["torch", 32],
];

const runRpc: Program = async (run, world) => {
  const client = world.terminals.rpcClient;
  const server = world.terminals.rpcServer;
  const scanned = () => server.print(logLine("scanned 1 inventories (left): 3 stacks"));

  const call = async (color: string, log: string) => {
    await run.step(world.packet("rpcClient", CC.lime));

    scanned();

    await run.wait(250);

    await run.step(world.packet("rpcServer", color));

    client.print(logLine(log));

    await run.wait(900);
  };

  for (;;) {
    client.set(["> modem-rpc", logLine("role: client")]);

    await run.wait(900);

    await call(CC.lightBlue, "Count oak_log = 64");

    await call(CC.red, "Count dirt = ItemNotFound(minecraft:dirt)");

    await run.step(world.packet("rpcClient", CC.lime));

    scanned();

    await run.wait(250);

    await Promise.all(
      LISTED.map(async ([name, count], i) => {
        await run.wait(i * 240);

        await run.step(world.packet("rpcServer", CC.lightBlue));

        client.print(logLine(`List minecraft:${name} x${count}`));
      }),
    );

    client.print(logLine("rpc done"));

    await run.wait(3500);
  }
};

/** What each scene's computers do while the scene is on screen. */
export const PROGRAM_RUNNERS: Record<StationId, Program> = {
  code: runHello,
  ui: runDashboard,
  peripherals: runStorage,
  me: runMe,
  rpc: runRpc,
};

/** What each computer shows before its scene first plays, so every scene looks alive from afar. */
export const showIdle = (world: World) => {
  const os = [{ text: "CraftOS 1.9", color: CC.yellow }];

  world.terminals.code.set([os, "> main"]);

  world.terminals.ui.set(["> dashboard", [{ text: "monitor_0 3x2", color: CC.lightBlue }]]);

  drawBoard(world);

  world.terminals.me.set(["> advanced-peripherals", chat("Steve", "!stock iron_ingot")]);

  world.terminals.rpcClient.set(["> modem-rpc", logLine("role: client")]);

  world.terminals.rpcServer.set([
    "> modem-rpc",
    logLine("role: server"),
    logLine("serving storage on channel 100"),
  ]);
};
