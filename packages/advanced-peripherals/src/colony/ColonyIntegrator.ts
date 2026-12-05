import { Lua, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { itemStack } from "../internal/decode.ts";
import { opt } from "../internal/fields.ts";
import { position } from "../internal/encode.ts";
import type { BuilderResource, Building, ColonyInfo, Request, Research, WorkOrder } from "./buildings.ts";
import type { Citizen, CitizenBuilding, Skill, Visitor } from "./citizens.ts";
import type { Position } from "../types/common.ts";

/**
 * A Colony Integrator (`colony_integrator`): the MineColonies colony it stands in. Outside a
 * colony, calls about it fail with `PeripheralCallError`.
 */
export interface ColonyIntegrator {
  readonly name: string;
  readonly isInColony: Effect.Effect<boolean, Peripheral.PeripheralFailure>;
  /** Whether `position` is inside the colony. */
  readonly isWithin: (position: Position) => Effect.Effect<boolean, Peripheral.PeripheralFailure>;
  readonly info: Effect.Effect<ColonyInfo, Peripheral.PeripheralFailure>;
  readonly citizens: Effect.Effect<ReadonlyArray<Citizen>, Peripheral.PeripheralFailure>;
  readonly visitors: Effect.Effect<ReadonlyArray<Visitor>, Peripheral.PeripheralFailure>;
  readonly buildings: Effect.Effect<ReadonlyArray<Building>, Peripheral.PeripheralFailure>;
  readonly requests: Effect.Effect<ReadonlyArray<Request>, Peripheral.PeripheralFailure>;
  readonly workOrders: Effect.Effect<ReadonlyArray<WorkOrder>, Peripheral.PeripheralFailure>;
  /** What a work order still needs; `None` if there is no such order, or no builder has it. */
  readonly workOrderResources: (
    id: number,
  ) => Effect.Effect<Option.Option<ReadonlyArray<BuilderResource>>, Peripheral.PeripheralFailure>;
  /** What the builder whose hut is at `position` needs; `None` if there is no builder's hut there. */
  readonly builderResources: (
    position: Position,
  ) => Effect.Effect<Option.Option<ReadonlyArray<BuilderResource>>, Peripheral.PeripheralFailure>;
  /** The research tree, by branch id. */
  readonly research: Effect.Effect<
    Readonly<Record<string, ReadonlyArray<Research>>>,
    Peripheral.PeripheralFailure
  >;
}

const civilian = (raw: Lua.LuaRecord) => {
  const get = Lua.at(raw);

  return Option.map(
    Option.all({
      id: get("id", Lua.number),
      name: get("name", Lua.string),
      saturation: get("saturation", Lua.number),
      happiness: get("happiness", Lua.number),
      age: get("isChild", Lua.literal("child", "adult")),
      gender: get("gender", Lua.literal("male", "female")),
    }),
    (fields) => ({
      ...fields,
      location: get("location", Lua.position),
      skills: Option.getOrElse(get("skills", Lua.dict(skill)), () => ({})),
      raw,
    }),
  );
};

const skill: Lua.Decoder<Skill> = (value) => {
  const get = Lua.at(value);

  return Option.all({ level: get("level", Lua.number), xp: get("xp", Lua.number) });
};

const building: Lua.Decoder<CitizenBuilding> = (value) => {
  const get = Lua.at(value);

  return Option.all({
    location: get("location", Lua.position),
    type: get("type", Lua.string),
    level: get("level", Lua.number),
  });
};

const work = (value: Lua.LuaValue) => {
  const get = Lua.at(value);

  return Option.map(
    Option.all({ at: building(value), name: get("name", Lua.string), job: get("job", Lua.string) }),
    ({ at, name, job }) => ({ ...at, name, job }),
  );
};

const flag = (raw: Lua.LuaRecord, key: string) => Option.getOrElse(opt(raw, key, Lua.boolean), () => false);

const citizen: Lua.Decoder<Citizen> = (value) =>
  Option.flatMap(Lua.record(value), (raw) =>
    Option.map(civilian(raw), (fields) => ({
      ...fields,
      bed: opt(raw, "bedPos", Lua.position),
      children: Option.getOrElse(opt(raw, "children", Lua.array(Lua.number)), () => []),
      state: Option.getOrElse(opt(raw, "state", Lua.string), () => "Idle"),
      work: opt(raw, "work", work),
      home: opt(raw, "home", building),
      needsBetterFood: flag(raw, "betterFood"),
      isAsleep: flag(raw, "isAsleep"),
      isIdle: flag(raw, "isIdle"),
      health: opt(raw, "health", Lua.number),
      maxHealth: opt(raw, "maxHealth", Lua.number),
      armor: opt(raw, "armor", Lua.number),
      toughness: opt(raw, "toughness", Lua.number),
    })),
  );

const visitor: Lua.Decoder<Visitor> = (value) =>
  Option.flatMap(Lua.record(value), (raw) =>
    Option.map(civilian(raw), (fields) => ({ ...fields, recruitCost: opt(raw, "recruitCost", itemStack) })),
  );

const assigned = (value: Lua.LuaValue) => {
  const get = Lua.at(value);

  return Option.all({ id: get("id", Lua.number), name: get("name", Lua.string) });
};

const buildingInfo: Lua.Decoder<Building> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        name: get("name", Lua.string),
        location: get("location", Lua.position),
        type: get("type", Lua.string),
        style: get("style", Lua.string),
        level: get("level", Lua.number),
        maxLevel: get("maxLevel", Lua.number),
        built: get("built", Lua.boolean),
        isUnderConstruction: get("isWorking", Lua.boolean),
        priority: get("priority", Lua.number),
        guarded: get("guarded", Lua.boolean),
        storageBlocks: get("storageBlocks", Lua.number),
        storageSlots: get("storageSlots", Lua.number),
      }),
      (fields) => ({
        ...fields,
        citizens: Option.getOrElse(get("citizens", Lua.array(assigned)), () => []),
        raw,
      }),
    );
  });

const request: Lua.Decoder<Request> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        id: get("id", Lua.string),
        name: get("name", Lua.string),
        description: get("desc", Lua.string),
        state: get("state", Lua.string),
        count: get("count", Lua.number),
        minCount: get("minCount", Lua.number),
        target: get("target", Lua.string),
      }),
      (fields) => ({ ...fields, items: Option.getOrElse(get("items", Lua.array(itemStack)), () => []), raw }),
    );
  });

const workOrder: Lua.Decoder<WorkOrder> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        id: get("id", Lua.number),
        priority: get("priority", Lua.number),
        isClaimed: get("isClaimed", Lua.boolean),
        buildingName: get("buildingName", Lua.string),
        type: get("type", Lua.string),
        targetLevel: get("targetLevel", Lua.number),
        workOrderType: get("workOrderType", Lua.string),
      }),
      (fields) => ({
        ...fields,
        builder: get("builder", Lua.position),
        location: get("location", Lua.position),
        raw,
      }),
    );
  });

const builderResource: Lua.Decoder<BuilderResource> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        displayName: get("displayName", Lua.string),
        status: get("status", Lua.string),
        available: get("available", Lua.number),
        delivering: get("delivering", Lua.number),
      }),
      (fields) => ({
        ...fields,
        item: get("item", itemStack),
        needed: Option.getOrElse(
          Option.orElse(get("needs", Lua.number), () => get("needed", Lua.number)),
          () => 0,
        ),
        raw,
      }),
    );
  });

const research: Lua.Decoder<Research> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        id: get("id", Lua.string),
        name: get("name", Lua.string),
        status: get("status", Lua.string),
        progress: get("progress", Lua.number),
      }),
      (fields) => ({
        ...fields,
        requiredTime: Option.getOrElse(get("requiredTime", Lua.number), () => 0),
        effects: Option.getOrElse(get("researchEffects", Lua.strings), () => []),
        children: Option.getOrElse(get("children", Lua.array(research)), () => []),
        raw,
      }),
    );
  });

export const ColonyIntegrator = Peripheral.kind(
  ["colony_integrator", "colonyIntegrator"],
  (device): ColonyIntegrator => {
    const number = (method: string) => device.get(Lua.number, method);
    const boolean = (method: string) => device.get(Lua.boolean, method);
    const resources = Lua.optional(Lua.array(builderResource));

    return {
      name: device.name,
      isInColony: boolean("isInColony"),
      isWithin: (at) => device.get(Lua.boolean, "isWithin", position(at)),
      info: Effect.all({
        id: number("getColonyID"),
        name: device.get(Lua.string, "getColonyName"),
        style: device.get(Lua.string, "getColonyStyle"),
        location: device.get(Lua.position, "getLocation"),
        happiness: number("getHappiness"),
        isActive: boolean("isActive"),
        isUnderAttack: boolean("isUnderAttack"),
        isUnderRaid: boolean("isUnderRaid"),
        citizens: number("amountOfCitizens"),
        maxCitizens: number("maxOfCitizens"),
        graves: number("amountOfGraves"),
        constructionSites: number("amountOfConstructionSites"),
      }),
      citizens: device.get(Lua.array(citizen), "getCitizens"),
      visitors: device.get(Lua.array(visitor), "getVisitors"),
      buildings: device.get(Lua.array(buildingInfo), "getBuildings"),
      requests: device.get(Lua.array(request), "getRequests"),
      workOrders: device.get(Lua.array(workOrder), "getWorkOrders"),
      workOrderResources: (id) => device.get(resources, "getWorkOrderResources", id),
      builderResources: (at) => device.get(resources, "getBuilderResources", position(at)),
      research: device.get(Lua.dict(Lua.array(research)), "getResearch"),
    };
  },
);
