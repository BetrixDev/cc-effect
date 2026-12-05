import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { build } from "./build.ts";
import { hasJdk, runOnCraftOS } from "./craftos.ts";
import { fixtureEvents } from "./test/fixtureEvents.ts";
import { spikeDetaches, spikeEvents } from "./test/spikeEvents.ts";

const fixtures = join(import.meta.dirname, "..", "fixtures");

const runFixture = (fixture: string, options: Parameters<typeof runOnCraftOS>[1] = {}) =>
  runOnCraftOS(build({ entry: join(fixtures, `${fixture}.ts`) }).code, { tickMs: 5, ...options });

const traceOf = (run: { readonly output: string }) => {
  const trace = run.output.split(/\r?\n/u);

  return (label: string) =>
    expect(trace.find((l) => l.startsWith(`${label}: `))?.slice(label.length + 2), run.output);
};

const withoutTime = (lines: ReadonlyArray<string>) =>
  lines.map((line) => line.replace(/^\d\d:\d\d:\d\d /u, ""));

describe.skipIf(!(await hasJdk()))("on a headless CC: Tweaked computer", () => {
  it("runs the scorecard", async () => {
    const run = await runFixture("scorecard");

    expect(run.ending).toBe("shut down");
    expect(run.screen.filter((line) => line.startsWith("PASS"))).toHaveLength(15);
    expect(run.screen).toContain("[headless] program returned");
  });

  it("drives timers and CC events as Streams, and runs finalizers on terminate", async () => {
    const run = await runFixture("events", { events: fixtureEvents, ready: "started" });

    const screen = withoutTime(run.screen);

    expect(screen).toContain("INFO redstone changed");
    expect(screen).toContain("INFO typed: hi!");
    expect(screen).toContain("INFO cleanup ran");
    expect(screen).toContain("Terminated");
  });

  it("draws on a monitor", async () => {
    const run = await runFixture("screens", { monitor: true });

    expect(run.monitor?.slice(0, 2)).toStrictEqual(["Status (39x12)", "shielding: LOW"]);
    expect(withoutTime(run.screen)).toContain("WARN no printer attached");
  });

  it("runs an effect/ui component: clicks update its Model and it renders again", async () => {
    const clicks = [500, 1000, 1500].map((at) => ({ at, event: ["mouse_click", 1, 3, 2] as const }));

    const run = await runFixture("ui-counter", {
      events: clicks,
      ready: "Count: 0",
      until: "Count: 3",
      seconds: 3,
    });

    expect(run.ending).toBe("done");
    expect(run.screen.slice(0, 2)).toStrictEqual(["Count: 3", " Add one"]);
  });

  it("records CC's peripheral behaviour: bare main-thread calls lose events, Raw.call doesn't, detach returns nil", async () => {
    const run = await runFixture("peripherals-spike", {
      peripherals: true,
      events: spikeEvents,
      detach: spikeDetaches,
      ready: "spike ready",
      seconds: 30,
    });

    const traced = traceOf(run);

    traced("chest.size").toBe("ok 27");

    traced("chest.getItemDetail(2)").toBe("ok nil");

    traced("chest.getItemDetail(99)").toBe("error Slot out of range (expected between 1 and 27)");

    traced("modem_message").toBe('{"modem_message","right",5,6,{hello="world",},0,}');

    traced("speaker.playNote").toMatch(/^first refused after (8|9|[1-3]\d) notes$/u);

    traced("speaker.playAudio x2").toBe("ok true,false");

    traced("relay.getInput(top) after setOutput").toBe("ok true");

    traced("drive.getMountPath").toBe('ok "disk"');

    traced("chars received").toBe(
      "idle 17/17, during bare main-thread calls 0/17, during Raw.call ones 17/17",
    );

    traced("300 ms timer due during bare main-thread calls fired").toBe("false");

    traced("300 ms timer due during Raw.call main-thread calls fired").toBe("true");

    traced("chest.getItemDetail x27 (ticks)").toMatch(/^sequential (2[7-9]|3\d), concurrent [1-4]$/u);

    traced("chest.pushItems(left, 1, 0) while left detaches").toBe("ok 0 -> ok nil (was present)");

    traced("drive.getDiskID() while front detaches").toBe("ok 3 -> ok nil (was present)");

    traced("after detach, peripheral.call(left, size)").toBe("ok nil");

    traced("Raw.call(sleep(0.1)) in a generator body").toBe("ok slept");

    traced("sleep(0.1) in a generator body").toBe("starting");

    expect(run.screen).toContain("exit code 1");
  });

  it("finds, wraps and serves peripherals by kind, and maps a detach to PeripheralDetached", async () => {
    const run = await runFixture("peripherals/core", {
      peripherals: true,
      ready: "core ready",
      detach: [{ side: "left", at: 2500 }],
      seconds: 20,
    });

    const traced = traceOf(run);

    traced("Service layer").toBe("top");

    traced("find(Monitor)").toBe("ok top");

    traced("wrap(Monitor, left)").toBe("error PeripheralTypeMismatch");

    traced("wrap(Monitor, nowhere)").toBe("error PeripheralNotFound");

    traced("findAll(inventory)").toBe("ok left");

    traced("generic(left).types").toBe("minecraft:chest,inventory");

    traced("generic(left).call(size)").toBe("ok {27,}");

    traced("generic(left).call(getItemDetail, 99)").toBe("error PeripheralCallError");

    traced("resized to").toBe("20x6");

    traced("textScale after setTextScale(2)").toBe("ok 2");

    traced("after detach, generic(left).call(size)").toBe("error PeripheralDetached");

    traced("after detach, find(inventory)").toBe("error PeripheralNotFound");

    expect(run.monitor?.[0]).toMatch(/^from the Screen/u);
  });

  it("lists, inspects and moves items in an inventory", async () => {
    const run = await runFixture("peripherals/inventory", {
      peripherals: true,
      ready: "inventory ready",
      seconds: 20,
    });

    const traced = traceOf(run);

    traced("size").toBe("ok 27");

    traced("list").toBe("ok 1=minecraft:cobblestonex64,5=minecraft:diamond_pickaxex1,6=minecraft:oak_logx12");

    traced("item(5)").toBe("ok diamond pickaxe max=1 damage=10");

    traced("item(6).tags").toBe("ok minecraft:logs");

    traced("item(2)").toBe("ok none");

    traced("item(99)").toBe("error PeripheralCallError");

    traced("itemLimit(1)").toBe("ok 64");

    traced("push").toBe("ok 10");

    traced("pull").toBe("ok 4");

    traced("push to nowhere").toBe("error PeripheralCallError");

    traced("list after").toBe(
      "ok 1=minecraft:cobblestonex58,2=minecraft:cobblestonex6,5=minecraft:diamond_pickaxex1,6=minecraft:oak_logx12",
    );

    traced("concurrent sizes").toBe("10");
  });

  it("receives modem messages on refcounted channels, and rejects bad channels", async () => {
    const run = await runFixture("peripherals/modem", {
      peripherals: true,
      ready: "modem ready",
      seconds: 20,
    });

    const traced = traceOf(run);

    traced("isWireless").toBe("ok true");

    traced("open while listening").toBe("ok true");

    traced("second").toBe('5/7:{hello="world",}@0');

    traced("open with one stream left").toBe("ok true");

    traced("first").toBe('5/7:{hello="world",}@0 5/5:42@0');

    traced("open after both").toBe("ok false");

    traced("messages(70000)").toBe("error ModemChannelError");

    traced("transmit(-1)").toBe("error ModemChannelError");

    traced("129 channels").toBe("error ModemChannelError");

    traced("open after 129").toBe("ok false");

    traced("find(WiredModem)").toBe("error PeripheralNotFound");

    traced("wrap(WiredModem, right)").toBe("error PeripheralTypeMismatch");
  });

  it("plays on a speaker, drives redstone and reads a disk drive", async () => {
    const run = await runFixture("peripherals/devices", {
      peripherals: true,
      ready: "devices ready",
      seconds: 30,
    });

    const traced = traceOf(run);

    traced("notes at once").toMatch(/^(8|9|1\d|20) played, (some|none) busy$/u);

    traced("notes with retry").toBe("ok all played");

    traced("play 3 chunks").toBe("ok done");

    traced("audio waited for the buffer").toBe("true");

    traced("stop").toBe("ok done");

    traced("relay changes").toBe("seen");

    traced("relay input(top)").toBe("ok true");

    traced("relay analogInput(left)").toBe("ok 7");

    traced("relay setAnalogOutput(16)").toBe("error RedstoneLevelError");

    traced("relay bundledInput(right)").toBe("ok red,white");

    traced("local output(back)").toBe("true");

    traced("local bundledOutput(left)").toBe("black,lime");

    traced("local setAnalogOutput(-1)").toBe("error RedstoneLevelError");

    traced("disk").toBe("ok 3 spike disk -");

    traced("disk after setLabel").toBe("ok 3 renamed disk -");

    traced("drive changes").toBe("seen");

    traced("disk after eject").toBe("ok none");
  });

  it("prints pages, runs commands, and reads computers, tanks and energy", async () => {
    const run = await runFixture("peripherals/more", {
      peripherals: "more",
      ready: "more ready",
      seconds: 20,
    });

    const traced = traceOf(run);

    traced("levels").toBe("64 ink, 1 paper");

    traced("page").toBe("ok 25x21, print -> 1,3, write -> 4,3");

    traced("unavailable").toBe("ink 63, paper 0");

    traced("command").toBe("say hi");

    traced("run say").toBe("ok ran");

    traced("run bogus").toBe("CommandFailed Unknown command");

    traced("computer").toBe("#7 neighbour");

    traced("isOn").toBe("false");

    traced("isOn after turnOn").toBe("true");

    traced("isOn after shutdown").toBe("false");

    traced("tanks").toBe("1=minecraft:waterx4000");

    traced("push 1000").toBe("ok 1000");

    traced("pull lava").toBe("ok 0");

    traced("push to nowhere").toBe("error PeripheralCallError");

    traced("energy").toBe("1200/10000");
  });
});
