/** A stat: its type (`minecraft:custom`, `minecraft:mined`, …) and id within it. */
export interface Stat {
  readonly type: string;
  readonly id: string;
}

const named = (id: string) => (id.includes(":") ? id : `minecraft:${id}`);

const of =
  (type: string) =>
  (id: string): Stat => ({ type: `minecraft:${type}`, id: named(id) });

/**
 * Builders for stats: `Stat.mined("diamond_ore")`, `Stat.custom("jump")`, and the common
 * `minecraft:custom` ones by name. Ids without a namespace get `minecraft:`.
 */
export const Stat = {
  custom: of("custom"),
  mined: of("mined"),
  crafted: of("crafted"),
  used: of("used"),
  broken: of("broken"),
  pickedUp: of("picked_up"),
  dropped: of("dropped"),
  killed: of("killed"),
  killedBy: of("killed_by"),
  playTime: of("custom")("play_time"),
  deaths: of("custom")("deaths"),
  mobKills: of("custom")("mob_kills"),
  playerKills: of("custom")("player_kills"),
  walked: of("custom")("walk_one_cm"),
  sprinted: of("custom")("sprint_one_cm"),
  jumps: of("custom")("jump"),
  damageDealt: of("custom")("damage_dealt"),
  damageTaken: of("custom")("damage_taken"),
  fishCaught: of("custom")("fish_caught"),
  timeSinceDeath: of("custom")("time_since_death"),
} as const;
