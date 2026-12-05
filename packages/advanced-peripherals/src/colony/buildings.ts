import type { Lua } from "@cc-effect/cc";
import type * as Option from "effect/Option";
import type { Position } from "../types/common.ts";
import type { ItemStack } from "../types/stacks.ts";

/** A colony building. */
export interface Building {
  readonly name: string;
  readonly location: Position;
  /** The schematic, e.g. `townhall`. */
  readonly type: string;
  /** The structure pack. */
  readonly style: string;
  readonly level: number;
  readonly maxLevel: number;
  readonly built: boolean;
  /** Whether it is waiting for, or under, construction. */
  readonly isUnderConstruction: boolean;
  readonly priority: number;
  readonly guarded: boolean;
  readonly storageBlocks: number;
  readonly storageSlots: number;
  readonly citizens: ReadonlyArray<{ readonly id: number; readonly name: string }>;
  readonly raw: Lua.LuaRecord;
}

/** A request for items from a building or citizen. */
export interface Request {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly state: string;
  readonly count: number;
  readonly minCount: number;
  /** Who asked. */
  readonly target: string;
  /** Items that would satisfy it. */
  readonly items: ReadonlyArray<ItemStack>;
  readonly raw: Lua.LuaRecord;
}

/** A builder's work order. */
export interface WorkOrder {
  readonly id: number;
  readonly priority: number;
  readonly isClaimed: boolean;
  /** The claiming builder's hut. */
  readonly builder: Option.Option<Position>;
  readonly location: Option.Option<Position>;
  readonly buildingName: string;
  readonly type: string;
  readonly targetLevel: number;
  /** `BUILD`, `UPGRADE`, `REPAIR`, `REMOVE`. */
  readonly workOrderType: string;
  readonly raw: Lua.LuaRecord;
}

/** A resource a builder needs. */
export interface BuilderResource {
  readonly item: Option.Option<ItemStack>;
  readonly displayName: string;
  /** `DONT_HAVE`, `NEED_MORE`, `HAVE_ENOUGH`, `IN_DELIVERY`, `NOT_NEEDED`. */
  readonly status: string;
  readonly needed: number;
  readonly available: number;
  readonly delivering: number;
  readonly raw: Lua.LuaRecord;
}

/** A research in the colony's research tree. */
export interface Research {
  readonly id: string;
  readonly name: string;
  /** `NOT_STARTED`, `IN_PROGRESS`, `FINISHED`. */
  readonly status: string;
  readonly progress: number;
  readonly requiredTime: number;
  readonly effects: ReadonlyArray<string>;
  readonly children: ReadonlyArray<Research>;
  readonly raw: Lua.LuaRecord;
}

/** The colony at a glance. */
export interface ColonyInfo {
  readonly id: number;
  readonly name: string;
  readonly style: string;
  readonly location: Position;
  readonly happiness: number;
  /** Whether any trusted player is online. */
  readonly isActive: boolean;
  readonly isUnderAttack: boolean;
  readonly isUnderRaid: boolean;
  readonly citizens: number;
  readonly maxCitizens: number;
  readonly graves: number;
  readonly constructionSites: number;
}
