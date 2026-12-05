import type { Lua } from "@cc-effect/cc";
import type * as Option from "effect/Option";
import type { Position } from "../types/common.ts";
import type { ItemStack } from "../types/stacks.ts";

/** A citizen skill's level and experience. */
export interface Skill {
  readonly level: number;
  readonly xp: number;
}

/** A building a citizen works at or lives in. */
export interface CitizenBuilding {
  readonly location: Position;
  /** The building's schematic, e.g. `farmer`. */
  readonly type: string;
  readonly level: number;
}

interface Civilian {
  readonly id: number;
  readonly name: string;
  readonly location: Option.Option<Position>;
  readonly age: "child" | "adult";
  readonly gender: "male" | "female";
  readonly saturation: number;
  readonly happiness: number;
  /** By skill name: `Athletics`, `Dexterity`, ... */
  readonly skills: Readonly<Record<string, Skill>>;
  readonly raw: Lua.LuaRecord;
}

/** A citizen of the colony. */
export interface Citizen extends Civilian {
  readonly bed: Option.Option<Position>;
  /** Ids of the citizen's children. */
  readonly children: ReadonlyArray<number>;
  /** What the citizen is doing, as MineColonies shows it (`Idle`, `Working`, ...). */
  readonly state: string;
  readonly work: Option.Option<CitizenBuilding & { readonly name: string; readonly job: string }>;
  readonly home: Option.Option<CitizenBuilding>;
  readonly needsBetterFood: boolean;
  readonly isAsleep: boolean;
  readonly isIdle: boolean;
  /** Present while the citizen is loaded in the world. */
  readonly health: Option.Option<number>;
  readonly maxHealth: Option.Option<number>;
  readonly armor: Option.Option<number>;
  readonly toughness: Option.Option<number>;
}

/** A visitor at the tavern, who may be recruited. */
export interface Visitor extends Civilian {
  readonly recruitCost: Option.Option<ItemStack>;
}
