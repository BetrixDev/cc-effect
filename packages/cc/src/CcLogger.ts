import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Formatter from "effect/Formatter";
import type * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import type * as LogLevel from "effect/LogLevel";
import { printUnsafe } from "./internal/print.ts";
import * as Term from "./Term.ts";

const levelColour: Readonly<Record<LogLevel.LogLevel, Term.ColourName>> = {
  All: "white",
  Fatal: "red",
  Error: "red",
  Warn: "orange",
  Info: "lightBlue",
  Debug: "grey",
  Trace: "grey",
  None: "white",
};

type AgentLevel = "debug" | "info" | "warn" | "error";

const agentLevel: Readonly<Record<LogLevel.LogLevel, AgentLevel>> = {
  All: "info",
  Fatal: "error",
  Error: "error",
  Warn: "warn",
  Info: "info",
  Debug: "debug",
  Trace: "debug",
  None: "info",
};

declare const __ccEffectLog: ((this: void, level: AgentLevel, text: string) => void) | undefined;

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

const formatPart = (part: unknown) => (typeof part === "string" ? part : Formatter.format(part));

interface Reported {
  readonly _tag?: unknown;
}

const isReported = (value: unknown): value is Reported => typeof value === "object" && value !== null;

const HIDDEN = new Set(["_tag", "message", "stack", "name", "cause"]);

const fieldsOf = (error: Reported) =>
  Object.entries(error)
    .filter(([key]) => !HIDDEN.has(key))
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]: readonly [string, unknown]) => `${key}=${formatPart(value)}`)
    .join(" ");

const nameOf = (error: Reported) => {
  if (typeof error._tag === "string") {
    return error._tag;
  }

  return error instanceof Error ? error.name : "Error";
};

const describe = (error: unknown) => {
  if (!isReported(error)) {
    return formatPart(error);
  }

  const message = error instanceof Error ? error.message : "";

  return [`${nameOf(error)}:`, message, fieldsOf(error)].filter((part) => part !== "").join(" ");
};

const summaryOf = (cause: Cause.Cause<unknown>) =>
  cause.reasons
    .map((reason) => {
      if (Cause.isFailReason(reason)) {
        return describe(reason.error);
      }

      return Cause.isDieReason(reason) ? describe(reason.defect) : "interrupted";
    })
    .join("\n");

/**
 * Writes `12:34:56 INFO message` lines to a CC terminal, the level in colour and a Cause in red, as
 * one line per error (`OutOfFuel: direction=up moved=0`). The agent, when there is one, gets the
 * full Cause with its stack traces.
 */
export const make = (redirect: ITerminal) =>
  Logger.make(({ cause, date, logLevel, message }) => {
    const parts: ReadonlyArray<unknown> = Array.isArray(message) ? message : [message];
    const colour = redirect.isColour();
    const previous = redirect.getTextColour();
    const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

    if (colour) {
      redirect.setTextColour(colours.grey);
    }

    redirect.write(`${time} `);

    if (colour) {
      redirect.setTextColour(colours[levelColour[logLevel]]);
    }

    redirect.write(`${logLevel.toUpperCase()} `);

    redirect.setTextColour(previous);

    const text = parts.map(formatPart).join(" ");
    const hasCause = cause.reasons.length > 0;

    if (text !== "" || !hasCause) {
      printUnsafe(redirect, text);
    }

    const pretty = hasCause ? Cause.pretty(cause) : "";

    if (hasCause) {
      if (colour) {
        redirect.setTextColour(colours.red);
      }

      printUnsafe(redirect, summaryOf(cause));

      redirect.setTextColour(previous);
    }

    if (__ccEffectLog !== undefined) {
      __ccEffectLog(agentLevel[logLevel], [text, pretty].filter((part) => part !== "").join("\n"));
    }
  });

/** Replaces the default (console) logger with one that writes through the Term service. */
export const layer: Layer.Layer<never, never, Term.Term> = Logger.layer([
  Effect.map(Term.Term, (t) => make(t.redirect)),
]);
