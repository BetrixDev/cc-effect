import type { Stat } from "./stats.ts";

/** How a stat's raw value is measured: game ticks, centimetres, tenths of a health point, or a plain count. */
export type Unit = "time" | "distance" | "damage" | "count";

const times = new Set([
  "minecraft:play_time",
  "minecraft:total_world_time",
  "minecraft:time_since_death",
  "minecraft:time_since_rest",
  "minecraft:sneak_time",
]);

/** The unit vanilla stores `stat` in. */
export const unitOf = (stat: Stat): Unit =>
  stat.type !== "minecraft:custom"
    ? "count"
    : times.has(stat.id)
      ? "time"
      : stat.id.endsWith("_one_cm")
        ? "distance"
        : stat.id.startsWith("minecraft:damage_")
          ? "damage"
          : "count";

const oneDecimal = (n: number) => String(Math.floor(n * 10 + 0.5) / 10);

/** `1234567` as `1,234,567`. */
export const formatCount = (n: number): string => {
  const digits = String(Math.floor(Math.abs(n)));
  const groups: Array<string> = [];

  for (let end = digits.length; end > 0; end -= 3) {
    groups.unshift(digits.slice(Math.max(0, end - 3), end));
  }

  return `${n < 0 ? "-" : ""}${groups.join(",")}`;
};

/** Ticks as `2d 4h`, `3h 12m`, `5m 3s` or `42s`. */
export const formatDuration = (ticks: number): string => {
  const seconds = Math.floor(ticks / 20);
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return days > 0
    ? `${days}d ${hours}h`
    : hours > 0
      ? `${hours}h ${minutes}m`
      : minutes > 0
        ? `${minutes}m ${seconds % 60}s`
        : `${seconds}s`;
};

/** Centimetres as `12 m` or `3.2 km`. */
export const formatDistance = (cm: number): string =>
  cm >= 100_000 ? `${oneDecimal(cm / 100_000)} km` : `${formatCount(Math.floor(cm / 100))} m`;

/** A stat's raw value, shown in its unit: `formatValue(Stat.playTime, 72000)` is `1h 0m`. */
export const formatValue = (stat: Stat, value: number): string => {
  const unit = unitOf(stat);

  return unit === "time"
    ? formatDuration(value)
    : unit === "distance"
      ? formatDistance(value)
      : unit === "damage"
        ? `${oneDecimal(value / 20)} hearts`
        : formatCount(value);
};
