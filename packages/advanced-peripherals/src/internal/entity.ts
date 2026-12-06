import { Lua } from "@cc-effect/cc";
import * as Option from "effect/Option";
import { opt, tagsOf } from "./fields.ts";
import type { Creature, Entity } from "../types/entities.ts";

/** An entity as AP's `entityToLua` and its living and animal versions give it. */
export const creature: Lua.Decoder<Creature> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        id: get("id", Lua.number),
        uuid: get("uuid", Lua.string),
        name: get("name", Lua.string),
        isGlowing: get("isGlowing", Lua.boolean),
        isInWall: get("isInWall", Lua.boolean),
        canFreeze: get("canFreeze", Lua.boolean),
      }),
      (fields): Creature => ({
        ...fields,
        tags: tagsOf(raw),
        health: opt(raw, "health", Lua.number),
        maxHealth: opt(raw, "maxHealth", Lua.number),
        lastDamageSource: opt(raw, "lastDamageSource", Lua.string),
        isBaby: opt(raw, "baby", Lua.boolean),
        inLove: opt(raw, "inLove", Lua.boolean),
        aggressive: opt(raw, "aggressive", Lua.boolean),
        shearable: opt(raw, "shareable", Lua.boolean),
        raw,
      }),
    );
  });

/** A creature with `x`, `y`, `z` relative to the peripheral. */
export const entity: Lua.Decoder<Entity> = (value) =>
  Option.flatMap(creature(value), (base) =>
    Option.map(
      Option.all({
        x: opt(base.raw, "x", Lua.number),
        y: opt(base.raw, "y", Lua.number),
        z: opt(base.raw, "z", Lua.number),
      }),
      (position): Entity => ({ ...base, ...position }),
    ),
  );
