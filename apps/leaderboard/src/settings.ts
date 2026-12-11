import type { Stat } from "@cc-effect/peripherals/stats";

/** One leaderboard to show: a vanilla stat, or a scoreboard objective. */
export type Board =
  | { readonly _tag: "Stat"; readonly title: string; readonly stat: Stat }
  | { readonly _tag: "Score"; readonly title: string; readonly objective: string };

/**
 * Settings from `/leaderboard/config`. `rows` per board, `seconds` each board stays up, the
 * `monitor` to use (unset: the first one found), its `textScale`, and `membersOnly`: with a Claim
 * Link attached, list only players its claim trusts.
 */
export interface Config {
  readonly boards: ReadonlyArray<Board>;
  readonly rows: number;
  readonly seconds: number;
  readonly monitor: string | undefined;
  readonly textScale: number;
  readonly membersOnly: boolean;
  /** Where the installer downloads updates from; the cc-effect site if unset. */
  readonly source: string | undefined;
}

const stat = (title: string, type: string, id: string): Board => ({
  _tag: "Stat",
  title,
  stat: { type: `minecraft:${type}`, id: `minecraft:${id}` },
});

/** The settings when `/leaderboard/config` sets nothing: five boards everyone has. */
export const defaultConfig: Config = {
  boards: [
    stat("Play time", "custom", "play_time"),
    stat("Deaths", "custom", "deaths"),
    stat("Mobs killed", "custom", "mob_kills"),
    stat("Diamond ore mined", "mined", "diamond_ore"),
    stat("Distance walked", "custom", "walk_one_cm"),
  ],
  rows: 10,
  seconds: 15,
  monitor: undefined,
  textScale: 1,
  membersOnly: false,
  source: undefined,
};
