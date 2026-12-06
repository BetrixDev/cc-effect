import type { Lua } from "@cc-effect/cc";
import type * as Option from "effect/Option";

/** An entity AP describes without a position: what an automata core looks at or holds. */
export interface Creature {
  /** The entity's id in this world session. */
  readonly id: number;
  readonly uuid: string;
  readonly name: string;
  /** Scoreboard tags. */
  readonly tags: ReadonlyArray<string>;
  /** For living entities. */
  readonly health: Option.Option<number>;
  readonly maxHealth: Option.Option<number>;
  /** For living entities: what last hurt it, if anything. */
  readonly lastDamageSource: Option.Option<string>;
  readonly isGlowing: boolean;
  readonly isInWall: boolean;
  readonly canFreeze: boolean;
  /** For animals. */
  readonly isBaby: Option.Option<boolean>;
  /** For animals. */
  readonly inLove: Option.Option<boolean>;
  /** For animals. */
  readonly aggressive: Option.Option<boolean>;
  /** For animals that can be sheared, when the turtle holds a tool. */
  readonly shearable: Option.Option<boolean>;
  readonly raw: Lua.LuaRecord;
}

/** An entity near a detector or turtle, positioned relative to it. */
export interface Entity extends Creature {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
