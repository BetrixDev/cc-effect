import { ApError, MeBridge, RsBridge } from "@cc-effect/advanced-peripherals";
import type {
  ApFailure,
  CraftingJob,
  CraftingTask,
  Resources,
  Stack,
  StorageBridge,
  StorageUsage,
} from "@cc-effect/advanced-peripherals";
import { Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { Entry, Snapshot, Task, Usage } from "../domain/inventory.ts";
import type { Kind } from "../domain/kinds.ts";

/** An ME or RS network, as Storage Brain uses it. Amounts are items or millibuckets. */
export interface Network {
  readonly bridge: "me" | "rs";
  readonly name: string;
  readonly snapshot: Effect.Effect<Snapshot, ApFailure>;
  readonly craft: (kind: Kind, id: string, amount: number) => Effect.Effect<CraftingJob, ApFailure>;
  readonly dump: (kind: Kind, id: string, amount: number, target: string) => Effect.Effect<number, ApFailure>;
  readonly cancel: (kind: Kind, id: string) => Effect.Effect<number, ApFailure>;
}

type Lists = {
  readonly [K in Kind]: Resources<Stack, string | { readonly name: string; readonly count?: number }>;
};

interface Source {
  readonly bridge: "me" | "rs";
  readonly shared: StorageBridge;
  readonly lists: Lists;
  readonly craftable: (kind: Kind) => Effect.Effect<ReadonlyArray<Stack>, ApFailure>;
  readonly craft: (kind: Kind, id: string, amount: number) => Effect.Effect<CraftingJob, ApFailure>;
  readonly cpus: Effect.Effect<{ readonly busy: number; readonly total: number } | undefined>;
}

const optional = <A, E>(effect: Effect.Effect<A, E>) =>
  effect.pipe(
    Effect.map((value): A | undefined => value),
    Effect.orElseSucceed(() => undefined),
  );

const toUsage = (usage: StorageUsage | undefined): Usage | undefined =>
  usage === undefined ? undefined : { used: usage.used, total: usage.total };

const entries = (stacks: ReadonlyArray<Stack>, craftable: ReadonlyArray<Stack>): ReadonlyArray<Entry> => {
  const patterns = new Set(craftable.map((stack) => stack.name));
  const result = new Map<string, Entry>();

  for (const stack of stacks) {
    const known = result.get(stack.name);

    result.set(stack.name, {
      id: stack.name,
      name: stack.displayName,
      count: (known?.count ?? 0) + stack.count,
      craftable: patterns.has(stack.name) || Option.getOrElse(stack.isCraftable, () => false),
    });
  }

  for (const stack of craftable) {
    if (!result.has(stack.name)) {
      result.set(stack.name, { id: stack.name, name: stack.displayName, count: 0, craftable: true });
    }
  }

  return [...result.values()];
};

const toTask = (task: CraftingTask): ReadonlyArray<Task> =>
  Option.match(task.resource, {
    onNone: () => [],
    onSome: (stack) => [
      {
        kind: stack.type,
        id: stack.name,
        name: stack.displayName,
        amount: task.quantity,
        progress: Option.getOrUndefined(
          Option.orElse(task.completion, () =>
            Option.map(task.crafted, (crafted) => crafted / Math.max(1, task.quantity)),
          ),
        ),
        jobId: Option.getOrUndefined(task.jobId),
      },
    ],
  });

const now = () => os.epoch("utc");

const kindList = (source: Source, kind: Kind) =>
  optional(
    Effect.all([source.lists[kind].list(), Effect.orElseSucceed(source.craftable(kind), () => [])], {
      concurrency: "unbounded",
    }).pipe(Effect.map(([stacks, craftable]) => entries(stacks, craftable))),
  );

const snapshotOf = (source: Source): Effect.Effect<Snapshot, ApFailure> =>
  Effect.gen(function* () {
    const online = yield* source.shared.isOnline;

    const [item, fluid, chemical] = yield* Effect.all(
      [source.lists.item.list(), kindList(source, "fluid"), kindList(source, "chemical")],
      { concurrency: "unbounded" },
    );

    const extra = yield* Effect.all(
      {
        craftableItems: Effect.orElseSucceed(source.craftable("item"), () => []),
        itemUsage: optional(source.lists.item.storage),
        fluidUsage: optional(source.lists.fluid.storage),
        chemicalUsage: optional(source.lists.chemical.storage),
        energy: optional(source.shared.energy),
        cpus: source.cpus,
        tasks: Effect.orElseSucceed(source.shared.craftingTasks, () => []),
      },
      { concurrency: "unbounded" },
    );

    return {
      at: now(),
      bridge: source.bridge,
      online,
      lists: { item: entries(item, extra.craftableItems), fluid, chemical },
      usage: {
        item: toUsage(extra.itemUsage),
        fluid: toUsage(extra.fluidUsage),
        chemical: toUsage(extra.chemicalUsage),
      },
      energy: extra.energy,
      cpus: extra.cpus,
      tasks: extra.tasks.flatMap(toTask),
    } satisfies Snapshot;
  });

const notCraftable = (bridge: string, kind: Kind) =>
  Effect.fail(new ApError({ peripheral: bridge, method: `craft ${kind}`, reason: "NOT_CRAFTABLE" }));

const make = (source: Source): Network => ({
  bridge: source.bridge,
  name: source.shared.name,
  snapshot: snapshotOf(source),
  craft: source.craft,
  dump: (kind, id, amount, target) => source.lists[kind].export({ name: id, count: amount }, target),
  cancel: (kind, id) => source.lists[kind].cancelCrafting({ name: id }),
});

const fromMe = (me: MeBridge): Network =>
  make({
    bridge: "me",
    shared: me,
    lists: { item: me.items, fluid: me.fluids, chemical: me.chemicals },
    craftable: (kind) =>
      kind === "item" ? me.items.craftable() : kind === "fluid" ? me.fluids.craftable() : Effect.succeed([]),
    craft: (kind, id, amount) =>
      kind === "item"
        ? me.items.craft({ name: id, count: amount })
        : kind === "fluid"
          ? me.fluids.craft({ name: id, count: amount })
          : notCraftable(me.name, kind),
    cpus: optional(me.craftingCpus).pipe(
      Effect.map((cpus) =>
        cpus === undefined || cpus.length === 0
          ? undefined
          : { busy: cpus.filter((cpu) => cpu.isBusy).length, total: cpus.length },
      ),
    ),
  });

const fromRs = (rs: RsBridge): Network =>
  make({
    bridge: "rs",
    shared: rs,
    lists: { item: rs.items, fluid: rs.fluids, chemical: rs.chemicals },
    craftable: (kind) =>
      rs[kind === "item" ? "items" : kind === "fluid" ? "fluids" : "chemicals"].craftable(),
    craft: (kind, id, amount) =>
      rs[kind === "item" ? "items" : kind === "fluid" ? "fluids" : "chemicals"].craft({
        name: id,
        count: amount,
      }),
    cpus: Effect.undefined,
  });

/** The network behind the first ME Bridge attached (or the one named), or else the first RS Bridge. */
export const findNetwork = (
  name: string | undefined,
): Effect.Effect<Network, Peripheral.PeripheralNotFound> => {
  if (name !== undefined) {
    return Peripheral.wrap(MeBridge, name).pipe(
      Effect.map(fromMe),
      Effect.catch(() => Effect.map(Peripheral.wrap(RsBridge, name), fromRs)),
      Effect.mapError(
        () => new Peripheral.PeripheralNotFound({ type: "me_bridge or rs_bridge", peripheral: name }),
      ),
    );
  }

  return Peripheral.find(MeBridge).pipe(
    Effect.map(fromMe),
    Effect.catch(() => Effect.map(Peripheral.find(RsBridge), fromRs)),
    Effect.mapError(() => new Peripheral.PeripheralNotFound({ type: "me_bridge or rs_bridge" })),
  );
};
