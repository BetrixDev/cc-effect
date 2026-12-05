import type { StationId } from "./stations";

/** The program each scene's computer runs, shown in the code panel. */
export const PROGRAMS: Record<StationId, { readonly file: string; readonly lines: ReadonlyArray<string> }> = {
  code: {
    file: "hello/src/main.ts",
    lines: [
      `import { CcRuntime, Term } from "@cc-effect/cc"`,
      `import * as Effect from "effect/Effect"`,
      ``,
      `const program = Effect.gen(function* () {`,
      `  const screen = yield* Term.Term`,
      `  yield* screen.clear`,
      `  yield* screen`,
      `    .print("Hello from Effect!")`,
      `    .pipe(screen.withColours({ text: "yellow" }))`,
      `  for (let tick = 1; tick <= 3; tick++) {`,
      `    yield* Effect.sleep("1 second")`,
      `    yield* Effect.log(\`tick \${tick}\`)`,
      `  }`,
      `})`,
      ``,
      `CcRuntime.runMain(program)`,
    ],
  },
  ui: {
    file: "dashboard/src/main.ts",
    lines: [
      `const Dashboard = Ui.component({ model, message: Msg })`,
      `  .make({`,
      `    init: () => ({ uptime: 0, storage: 50, on: true }),`,
      `    update: {`,
      `      Tick: ($) =>`,
      `        $.evolve({ uptime: inc, storage: charge }),`,
      `      Toggle: ($) => $.evolve({ on: (on) => !on }),`,
      `    },`,
      `    subscriptions: () => [`,
      `      Subscription.make("tick", Stream.tick("1 second")`,
      `        .pipe(Stream.as(Msg.Tick()))),`,
      `    ],`,
      `    view: (h, { uptime, storage, on }) =>`,
      `      h.box.children(`,
      `        h.text(\`BASE STATUS  up \${clock(uptime)}\`),`,
      `        h.meter.value(storage / 100),`,
      `        h.button(on ? "Stop" : "Start")`,
      `          .on("press", Msg.Toggle()),`,
      `      ),`,
      `  })`,
    ],
  },
  lua: {
    file: "hello/dist/main.lua",
    lines: [
      `local ____cc = require("cc-effect.cc.index")`,
      `local CcRuntime = ____cc.CcRuntime`,
      `local Term = ____cc.Term`,
      `local Effect = require("effect.Effect")`,
      ``,
      `local program = Effect:gen(__TS__Generator(function(self)`,
      `  local screen = __TS__DelegatedYield(Term.Term)`,
      `  __TS__DelegatedYield(screen.clear)`,
      `  __TS__DelegatedYield(screen:print("Hello from Effect!")`,
      `    :pipe(screen:withColours({text = "yellow"})))`,
      `  do`,
      `    local tick = 1`,
      `    while tick <= 3 do`,
      `      __TS__DelegatedYield(Effect:sleep("1 second"))`,
      `      __TS__DelegatedYield(Effect:log("tick " .. tostring(tick)))`,
      `      tick = tick + 1`,
      `    end`,
      `  end`,
      `end))`,
      `CcRuntime:runMain(program)`,
    ],
  },
  peripherals: {
    file: "storage/src/main.ts",
    lines: [
      `const totals = Effect.gen(function* () {`,
      `  const inventories = yield* Peripheral.findAll(Inventory)`,
      `  const lists = yield* Effect.forEach(`,
      `    inventories,`,
      `    (inventory) => inventory.list,`,
      `    { concurrency: "unbounded" },`,
      `  )`,
      `  const counts = new Map<string, number>()`,
      `  for (const stack of lists.flat()) {`,
      `    const seen = counts.get(stack.name) ?? 0`,
      `    counts.set(stack.name, seen + stack.count)`,
      `  }`,
      `  return { inventories: inventories.length, counts }`,
      `})`,
      ``,
      `const display = board.pipe(`,
      `  Effect.repeat(Schedule.spaced("5 seconds")),`,
      `)`,
    ],
  },
  rpc: {
    file: "modem-rpc/src/main.ts",
    lines: [
      `const StorageRpcs = RpcGroup.make(`,
      `  Rpc.make("Count", {`,
      `    payload: { item: Schema.String },`,
      `    success: Schema.Int,`,
      `    error: ItemNotFound,`,
      `  }),`,
      `  Rpc.make("List", { success: Stack, stream: true }),`,
      `)`,
      ``,
      `// storage computer`,
      `const Server = RpcServer.layer(StorageRpcs).pipe(`,
      `  Layer.provide(ModemRpc.layerServer({ modem, channel })),`,
      `)`,
      ``,
      `// client computer`,
      `const storage = yield* RpcClient.make(StorageRpcs)`,
      `yield* storage.Count({ item: "minecraft:oak_log" })`,
      `yield* storage.List().pipe(Stream.runForEach(log))`,
    ],
  },
};

const KEYWORDS = new Set([
  "import",
  "from",
  "as",
  "const",
  "function",
  "yield",
  "for",
  "let",
  "new",
  "return",
  "export",
  "local",
  "end",
  "do",
  "while",
  "self",
]);

const TOKEN =
  /(\/\/.*$|--.*$)|("[^"]*"|`[^`]*`)|(\b[A-Za-z_]\w*\b)(?=\()|(\b[A-Za-z_]\w*\b)|(\d+)|([^\w"`]+?)/g;

const kind = (comment?: string, str?: string, call?: string, word?: string, num?: string) => {
  if (comment !== undefined) {
    return "hb-c";
  }

  if (str !== undefined) {
    return "hb-s";
  }

  if (call !== undefined) {
    return KEYWORDS.has(call) ? "hb-k" : "hb-f";
  }

  if (word !== undefined) {
    return KEYWORDS.has(word) ? "hb-k" : undefined;
  }

  return num === undefined ? undefined : "hb-n";
};

/** Split a line of TypeScript or Lua into highlighted tokens: enough for these snippets. */
export const tokens = (line: string) =>
  Array.from(line.matchAll(TOKEN), ([text, comment, str, call, word, num]) => ({
    cls: kind(comment, str, call, word, num),
    text,
  }));
