import type { Kind } from "./kinds.ts";

const itemUnits = new Map<string, number>([
  ["", 1],
  ["k", 1000],
  ["m", 1_000_000],
  ["st", 64],
  ["stack", 64],
  ["stacks", 64],
]);

const fluidUnits = new Map<string, number>([
  ["", 1000],
  ["b", 1000],
  ["kb", 1_000_000],
  ["mb", 1],
]);

const isDigit = (char: string) => char >= "0" && char <= "9";

const split = (text: string) => {
  let end = 0;

  while (end < text.length && (isDigit(text.charAt(end)) || text.charAt(end) === ".")) {
    end += 1;
  }

  const digits = text.slice(0, end);
  const dots = digits.split(".").length - 1;
  const valid = digits.length > 0 && isDigit(digits.charAt(0)) && isDigit(digits.slice(-1));

  return valid && dots <= 1 ? { digits, unit: text.slice(end) } : undefined;
};

/**
 * Reads an amount typed in chat. Items: `500`, `10k`, `1.5m`, `2st` (stacks of 64). Fluids and
 * chemicals are in buckets: `64`, `64b`, `2kb` (thousands of buckets), `500mb` (millibuckets);
 * they come back in millibuckets, as the storage networks count them. `,` and `_` are ignored.
 * `undefined` if it isn't an amount.
 */
export const parseAmount = (text: string, kind: Kind): number | undefined => {
  const parts = split(text.toLowerCase().replaceAll(",", "").replaceAll("_", ""));
  const scale = parts === undefined ? undefined : (kind === "item" ? itemUnits : fluidUnits).get(parts.unit);

  return parts === undefined || scale === undefined
    ? undefined
    : Math.round(Number.parseFloat(parts.digits) * scale);
};

const grouped = (value: number) => {
  const digits = String(Math.floor(value));
  const groups: Array<string> = [];

  for (let end = digits.length; end > 0; end -= 3) {
    groups.unshift(digits.slice(Math.max(0, end - 3), end));
  }

  return groups.join(",");
};

const scaled = (value: number, unit: number, suffix: string) => {
  const amount = value / unit;

  return `${amount < 10 ? amount.toFixed(2) : amount < 100 ? amount.toFixed(1) : amount.toFixed(0)}${suffix}`;
};

/** A count in at most 6 characters: `3,104`, `14.0k`, `1.20M`, `3.5G`. */
export const formatCount = (value: number): string => {
  const sign = value < 0 ? "-" : "";
  const size = Math.abs(value);

  if (size < 10_000) {
    return `${sign}${grouped(size)}`;
  }

  if (size < 1_000_000) {
    return `${sign}${scaled(size, 1000, "k")}`;
  }

  return size < 1_000_000_000
    ? `${sign}${scaled(size, 1_000_000, "M")}`
    : `${sign}${scaled(size, 1_000_000_000, "G")}`;
};

/** An amount of `kind`: a count of items, or millibuckets shown as buckets (`64B`, `250mB`). */
export const formatAmount = (value: number, kind: Kind): string => {
  if (kind === "item") {
    return formatCount(value);
  }

  if (Math.abs(value) < 1000) {
    return `${Math.round(value)}mB`;
  }

  const buckets = value / 1000;

  return Math.abs(buckets) < 10 ? `${buckets.toFixed(1)}B` : `${formatCount(Math.round(buckets))}B`;
};
