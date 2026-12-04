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

/** Writes `12:34:56 INFO message` lines to a CC terminal, the level in colour and a Cause in red. */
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

      printUnsafe(redirect, pretty);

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
