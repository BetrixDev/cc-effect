import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const fixture = (name: string) => join(import.meta.dirname, "..", "fixtures", `${name}.ts`);

const traceOf = (run: { readonly output: string }) => {
  const trace = run.output.split(/\r?\n/u);

  return (label: string) =>
    expect(trace.find((line) => line.startsWith(`${label}: `))?.slice(label.length + 2), run.output);
};

const printed = (run: { readonly output: string }, prefix: string) =>
  run.output.split(/\r?\n/u).filter((line) => line.startsWith(prefix));

describe.skipIf(!(await hasJdk()))("@cc-effect/create on a headless CC: Tweaked computer", () => {
  let create = "";

  let logistics = "";

  beforeAll(() => {
    create = build({ entry: fixture("create") }).code;

    logistics = build({ entry: fixture("logistics") }).code;
  });

  it("drives Create's kinetic and train peripherals", async () => {
    const run = await runOnCraftOS(create, {
      peripherals: "create",
      tickMs: 5,
      seconds: 30,
      ready: "create ready",
      until: "create done",
      events: [
        { at: 100, event: ["speed_change", "right", 1] },
        { at: 200, event: ["speed_change", "left", 64] },
        { at: 200, event: ["stress_change", "right", 256, 2048] },
        { at: 250, event: ["overstressed", "right"] },
        { at: 200, event: ["train_arrival", "front", "Express"] },
        { at: 200, event: ["train_signal_state_change", "top", "RED"] },
      ],
    });

    const traced = traceOf(run);

    expect(run.ending, run.output).toBe("done");

    traced("speed").toBe("ok 32");

    traced("stress").toBe("ok 128/2048");

    traced("setTargetSpeed(-64)").toBe("ok done");

    traced("targetSpeed").toBe("ok -64");

    traced("setTargetSpeed(300)").toBe(
      "error CreateInvalidArgument speed must be a whole number from -256 to 256, got 300",
    );

    traced("rotate(-90, fast)").toBe("ok done");

    traced("isRunning after rotate").toBe("ok false");

    traced("move(3, no wait)").toBe("ok done");

    traced("isRunning after move").toBe("ok true");

    expect(printed(run, "[gearshift] ")).toStrictEqual(["[gearshift] rotate 90 -2", "[gearshift] move 3 1"]);

    traced("stationName").toBe("ok Central");

    traced("trainName").toBe("ok Express");

    traced("wait").toBe(
      "ok Delay(90 seconds) ; Idle(2 minutes) ; Delay(30 ticks) ; " +
        "Powered&Unloaded|Powered&PlayerCount(2 false) ; Powered|Unloaded&PlayerCount(2 false)",
    );

    traced("schedule before").toBe("ok none");

    traced("setSchedule").toBe("ok done");

    expect(printed(run, "[station] schedule ")).toStrictEqual([
      "[station] schedule {Cyclic=true,Entries=[" +
        "{Conditions=[[{Data={TimeUnit=1,Value=10},Id=create:delay},{Data={Item={Count=1,id=minecraft:iron_ingot},Measure=1,Operator=0,Threshold=64},Id=create:item_threshold}],[{Data={Hour=8,Minute=30,Rotation=1},Id=create:time_of_day}]],Instruction={Data={Text=Central*},Id=create:destination}}," +
        "{Instruction={Data={Value=50},Id=create:throttle}}," +
        "{Conditions=[[{Data={Frequency=[{Count=1,id=minecraft:redstone},{}],Inverted=1},Id=create:redstone_link},{Data={Count=1,Exact=1},Id=create:player_count},{Data={},Id=create:powered}]],Instruction={Data={Text=Mine},Id=create:destination}}]}",
    ]);

    traced("schedule").toBe(
      "ok cyclic=true Destination(Central*)[Delay(10 seconds)&ItemThreshold(minecraft:iron_ingot > 64 stacks)|TimeOfDay(8:30/12000)] " +
        "Throttle[] Destination(Mine)[RedstoneLink(minecraft:redstone+none false)&PlayerCount(1 true)&Powered]",
    );

    traced("setSchedule(empty)").toBe("error CreateInvalidArgument a schedule needs at least one entry");

    traced("reach(Central*)").toBe("ok Reachable 120.5");

    traced("reach(Island)").toBe("ok CannotReach");

    traced("reach(Nowhere)").toBe("ok NoTarget");

    traced("signal").toBe("ok GREEN ENTRY_SIGNAL Express");

    traced("setForcedRed").toBe("ok true");

    traced("disassemble").toBe("ok done");

    traced("trainName gone").toBe("ok none");

    traced("schedule gone").toBe("ok none");

    traced("setTrainName gone").toBe("error CreateError there is no train present");

    traced("speed changes").toBe("ok 64");

    traced("stress changes").toBe("ok 256/2048,Overstressed");

    traced("train movements").toBe("ok Arrival Express");

    traced("signal changes").toBe("ok RED");
  });

  it("drives Create's display, logistics peripherals and a tweaked controller", async () => {
    const run = await runOnCraftOS(logistics, {
      peripherals: "create-logistics",
      tickMs: 5,
      seconds: 30,
      ready: "logistics ready",
      until: "logistics done",
    });

    const traced = traceOf(run);

    expect(run.ending, run.output).toBe("done");

    traced("display size").toBe("ok 4x16");

    traced("display show").toBe("ok done");

    expect(printed(run, "[display] ")).toStrictEqual(["[display] |Stock|", "[display] |Iron: 1000 ✓|"]);

    traced("display cursor").toBe("ok 13,2");

    traced("display setCursor(0, 1)").toBe(
      "error CreateInvalidArgument cursor position must be whole numbers from 1, got 0, 1",
    );

    traced("nixie text").toBe("ok done");

    traced("nixie signal").toBe("ok done");

    traced("nixie bad signal").toBe(
      "error CreateInvalidArgument glowWidth must be a whole number from 1 to 4",
    );

    expect(printed(run, "[nixie] ")).toStrictEqual([
      "[nixie] text 12 red",
      "[nixie] signal 2 null {blinkPeriod=10,r=255}",
    ]);

    traced("stock").toBe("ok minecraft:iron_ingotx1000,minecraft:cobblestonex5000,minecraft:oak_logx32");

    traced("detailedStock").toBe("ok Iron Ingot#c:ingots,Cobblestone#c:cobblestones,Oak Log#minecraft:logs");

    traced("stockItem(2)").toBe("ok minecraft:cobblestone");

    traced("request").toBe("ok 64");

    expect(printed(run, "[stock] ")).toStrictEqual([
      "[stock] request Home {_requestCount=64,name=minecraft:iron_ingot} {count={_op=>=,value=16},name={_op=glob,value=*_log},tags={minecraft:logs=true}}",
    ]);

    traced("request bad limit").toBe(
      "error CreateInvalidArgument limit must be a whole number from 1, got 0",
    );

    traced("payments").toBe("ok 1:minecraft:emeraldx3");

    traced("makePackage").toBe("ok true");

    traced("makePackage again").toBe("ok false");

    traced("held").toBe("ok some");

    traced("box editable").toBe("ok true");

    traced("box setAddress").toBe("ok Mine");

    traced("box contents").toBe("ok minecraft:iron_ingotx16");

    traced("box order").toBe(
      "ok #7 final=true minecraft:iron_ingotx16 2*[minecraft:iron_ingot,none,none,none,minecraft:stick,none,none,none,none]",
    );

    traced("box after it left").toBe("error CreateError Package is not editable");

    traced("package events").toBe("ok Created");

    traced("setItems").toBe("ok done");

    traced("setCraft").toBe("ok done");

    traced("setItems(10)").toBe("error CreateInvalidArgument at most 9 slots, got 10");

    traced("setItems(count 300)").toBe(
      "error CreateInvalidArgument count for minecraft:dirt must be a whole number from 1 to 256",
    );

    expect(printed(run, "[requester] ")).toStrictEqual([
      "[requester] set 9 minecraft:iron_ingot*1,-,minecraft:stick*4,-,-,-,-,-,-",
      "[requester] craft 2 -,minecraft:iron_ingot*1,-,-,minecraft:stick*1,-,-,-,-",
    ]);

    traced("requester items").toBe("ok minecraft:iron_ingotx4,minecraft:stickx2");

    traced("requester mode").toBe("ok strict");

    traced("controller states").toBe("ok none/false/0/0 steve/true/0.5/0 steve/false/0/0 none/false/0/0");

    traced("controller presses").toBe("ok Pressed a,Released a");

    traced("controller uses").toBe("ok Started 1,Stopped 1");

    traced("controller button(a)").toBe("ok false");

    traced("controller fullPrecision").toBe("ok true");
  });
});
