import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { promisify } from "node:util";
import type { ScheduledEvent } from "./emulate.ts";

const CC_VERSION = "1.122.0";
const CC_MAVEN = "https://maven.squiddev.cc";
const CENTRAL = "https://repo1.maven.org/maven2";

const JARS: ReadonlyArray<string> = [
  `${CC_MAVEN}/cc/tweaked/cc-tweaked-1.21.1-core/${CC_VERSION}/cc-tweaked-1.21.1-core-${CC_VERSION}.jar`,
  `${CC_MAVEN}/cc/tweaked/cc-tweaked-1.21.1-core-api/${CC_VERSION}/cc-tweaked-1.21.1-core-api-${CC_VERSION}.jar`,
  `${CC_MAVEN}/cc/tweaked/cobalt/0.9.10/cobalt-0.9.10.jar`,
  `${CENTRAL}/com/google/guava/guava/32.1.2-jre/guava-32.1.2-jre.jar`,
  `${CENTRAL}/com/google/guava/failureaccess/1.0.1/failureaccess-1.0.1.jar`,
  `${CENTRAL}/it/unimi/dsi/fastutil/8.5.12/fastutil-8.5.12.jar`,
  `${CENTRAL}/org/slf4j/slf4j-api/2.0.9/slf4j-api-2.0.9.jar`,
  `${CENTRAL}/org/slf4j/slf4j-nop/2.0.9/slf4j-nop-2.0.9.jar`,
  `${CENTRAL}/org/jetbrains/kotlin/kotlin-stdlib/2.1.0/kotlin-stdlib-2.1.0.jar`,
  `${CENTRAL}/com/jcraft/jzlib/1.1.3/jzlib-1.1.3.jar`,
  ...[
    "buffer",
    "common",
    "transport",
    "transport-native-unix-common",
    "handler",
    "codec",
    "codec-http",
    "resolver",
  ].map((n) => `${CENTRAL}/io/netty/netty-${n}/4.1.97.Final/netty-${n}-4.1.97.Final.jar`),
];

const runner = join(import.meta.dirname, "..", "headless", "HeadlessComputer.java");
const run = promisify(execFile);

/** Where the CC jars and the compiled runner are kept. */
export const defaultCraftOSDir = join(import.meta.dirname, "..", ".craftos");

/** Whether `java` and `javac` (JDK 17 or later) are on the PATH. */
export const hasJdk = async () => {
  try {
    await run("javac", ["-version"]);

    return true;
  } catch {
    return false;
  }
};

/**
 * Downloads CC: Tweaked's core library and its dependencies into `dir`, once, and compiles the
 * runner (`headless/HeadlessComputer.java`) against them.
 */
export const prepareCraftOS = async (dir = defaultCraftOSDir) => {
  const lib = join(dir, "lib");
  const classes = join(dir, "classes");

  mkdirSync(lib, { recursive: true });

  for (const url of JARS) {
    const file = join(lib, url.slice(url.lastIndexOf("/") + 1));

    if (!existsSync(file)) {
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`Downloading ${url} failed: ${response.status}`);
      }

      writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    }
  }

  const classpath = readdirSync(lib)
    .filter((f) => f.endsWith(".jar"))
    .map((f) => join(lib, f))
    .join(delimiter);

  const compiled = join(classes, "HeadlessComputer.class");

  if (!existsSync(compiled) || statSync(compiled).mtimeMs < statSync(runner).mtimeMs) {
    await run("javac", ["-cp", classpath, "-d", classes, runner]);
  }

  const core = join(lib, `cc-tweaked-1.21.1-core-${CC_VERSION}.jar`);

  return { classpath: `${classes}${delimiter}${classpath}`, core };
};

/** How a run on a headless CC computer went. */
export interface CraftOSRun {
  readonly ending: "shut down" | "done" | "timed out";
  readonly screen: ReadonlyArray<string>;
  readonly monitor: ReadonlyArray<string> | undefined;
  readonly output: string;
}

const screenAfter = (lines: ReadonlyArray<string>, name: string) => {
  const start = lines.findIndex((l) => l.startsWith(`+-- ${name} `));

  if (start === -1) {
    return undefined;
  }

  const end = lines.findIndex((l, i) => i > start && l.startsWith("+-"));

  return lines.slice(start + 1, end).map((l) => l.slice(1, -1).trimEnd());
};

const eventLine = ({ at, event: [name, ...params] }: ScheduledEvent) =>
  [
    String(at),
    name,
    ...params.map((p) => (typeof p === "number" ? `n:${p}` : typeof p === "boolean" ? `b:${p}` : `s:${p}`)),
  ].join("\t");

/**
 * Runs a built program on a real CC: Tweaked computer, headless: CC's core library, BIOS, ROM and
 * shell on Cobalt, with its yield timeout and 1 MB disk. Needs a JDK; `prepareCraftOS` downloads
 * the rest. Events are queued at the given ms of game time; `tickMs` below 50 runs game time faster
 * than real time; `http` enables CC's HTTP and websocket APIs for the local network
 * (`"game"`: the game's default rules, public addresses only). With `ready`, event times count
 * from when that text first shows on the screen or monitor, so a program slow to start misses none.
 * The computer shuts down when the program returns, once `until`'s text shows (`"done"`; a line a
 * fake prints, such as a chat box message, counts too), or after `seconds`. `peripherals` attaches the monitor plus fakes on the other sides (a chest on `left`, a
 * loopback modem on `right`, a speaker on `back`, a redstone relay on `bottom` and a drive on
 * `front`; see `headless/HeadlessComputer.java`); `"more"` attaches instead a printer, a command
 * block, a neighbouring computer, a fluid tank and an energy cell; `"ap"` attaches Advanced
 * Peripherals fakes (a chat box, a player detector, an environment detector, a geo scanner and an ME
 * bridge); `"automata"` attaches AP's turtle upgrades (a compass, weak, end and overpowered
 * husbandry automata cores, and a chunky upgrade); `"brain"` attaches what Storage Brain uses (a chat
 * box, a barrel to dump into, a player detector and a stateful storage network behind an ME bridge;
 * `"brain-rs"` an RS bridge instead, `"brain-ap08"` Advanced Peripherals 0.8's chat box, player detector and ME bridge); `"create"` attaches Create fakes
 * on every side, the monitor's included (a speedometer, a stressometer, a speed controller, a
 * sequenced gearshift, a train station and a train signal on `top`), and `"create-logistics"` a
 * display link, a stock ticker, a packager, a redstone requester, a tweaked controller and a nixie
 * tube on `top`; `"cceffect"` attaches CC: Effect Peripherals fakes (a Stats Reader on `left`, a
 * Claim Link on `right`). `monitorSize` is the monitor's size at text scale 1 (39x12 by
 * default); `files` are written onto the computer (path to text) before it starts; `detach` removes the peripheral on a side at
 * that many ms of game time, counted like events.
 */
export const runOnCraftOS = async (
  code: string,
  options: {
    readonly events?: ReadonlyArray<ScheduledEvent> | undefined;
    readonly monitor?: boolean | undefined;
    readonly peripherals?:
      | boolean
      | "more"
      | "ap"
      | "automata"
      | "brain"
      | "brain-rs"
      | "brain-ap08"
      | "create"
      | "create-logistics"
      | "cceffect"
      | undefined;
    readonly monitorSize?: readonly [width: number, height: number] | undefined;
    readonly files?: Readonly<Record<string, string>> | undefined;
    readonly detach?: ReadonlyArray<{ readonly side: string; readonly at: number }> | undefined;
    readonly http?: boolean | "game" | undefined;
    readonly seconds?: number | undefined;
    readonly tickMs?: number | undefined;
    readonly ready?: string | undefined;
    readonly until?: string | undefined;
    readonly dir?: string | undefined;
  } = {},
) => {
  const { classpath, core } = await prepareCraftOS(options.dir);

  const work = mkdtempSync(join(tmpdir(), "cc-effect-craftos-"));

  try {
    const program = join(work, "program.lua");
    const events = join(work, "events.txt");

    writeFileSync(program, code);

    writeFileSync(events, (options.events ?? []).map(eventLine).join("\n"));

    const files = join(work, "files");

    for (const [path, text] of Object.entries(options.files ?? {})) {
      mkdirSync(dirname(join(files, path)), { recursive: true });

      writeFileSync(join(files, path), text);
    }

    const args = [
      "-Xss16m",
      "-cp",
      classpath,
      "HeadlessComputer",
      "--core",
      core,
      "--program",
      program,
      "--events",
      events,
      "--seconds",
      String(options.seconds ?? 10),
      "--tick-ms",
      String(options.tickMs ?? 50),
      ...(options.monitor === true ? ["--monitor"] : []),
      ...(options.peripherals === true ? ["--peripherals"] : []),
      ...(typeof options.peripherals === "string" ? ["--peripherals", options.peripherals] : []),
      ...(options.monitorSize === undefined ? [] : ["--monitor-size", options.monitorSize.join("x")]),
      ...(options.files === undefined ? [] : ["--files", files]),
      ...(options.detach === undefined || options.detach.length === 0
        ? []
        : ["--detach", options.detach.map(({ side, at }) => `${side}@${at}`).join(",")]),
      ...(options.http === true ? ["--http"] : []),
      ...(options.http === "game" ? ["--http", "game"] : []),
      ...(options.ready === undefined ? [] : ["--ready", options.ready]),
      ...(options.until === undefined ? [] : ["--until", options.until]),
    ];

    const { stdout } = await run("java", args, { maxBuffer: 16 * 1024 * 1024 });

    const lines = stdout.split(/\r?\n/u);

    const result: CraftOSRun = {
      ending: stdout.includes("[headless] shut down")
        ? "shut down"
        : stdout.includes("[headless] done")
          ? "done"
          : "timed out",
      screen: screenAfter(lines, "computer") ?? [],
      monitor: screenAfter(lines, "monitor"),
      output: stdout,
    };

    return result;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};
