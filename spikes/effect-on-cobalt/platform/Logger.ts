// A logger for CC terminals: `12:34:56 INFO message`, with the level in colour, written through the
// Term service (so logs can go to a monitor). Failures print their Cause in red.
import * as Cause from "../effect/Cause.ts"
import * as Effect from "../effect/Effect.ts"
import * as Formatter from "../effect/Formatter.ts"
import type * as Layer from "../effect/Layer.ts"
import * as Logger from "../effect/Logger.ts"
import type * as LogLevel from "../effect/LogLevel.ts"
import type { Redirect } from "./globals.ts"
import * as Term from "./Term.ts"

const levelColour: Record<LogLevel.LogLevel, Term.Colour> = {
  All: "white",
  Fatal: "red",
  Error: "red",
  Warn: "orange",
  Info: "lightBlue",
  Debug: "grey",
  Trace: "grey",
  None: "white",
}

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)

const formatPart = (part: unknown): string => (typeof part === "string" ? part : Formatter.format(part))

/** Writes log lines to a CC terminal object. */
export const make = (redirect: Redirect): Logger.Logger<unknown, void> =>
  Logger.make(({ cause, date, logLevel, message }) => {
    const parts = Array.isArray(message) ? message : [message]
    const colour = redirect.isColour()
    const previous = redirect.getTextColour()
    const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    if (colour) redirect.setTextColour(colours.grey)
    redirect.write(`${time} `)
    if (colour) redirect.setTextColour(colours[levelColour[logLevel]])
    redirect.write(`${logLevel.toUpperCase()} `)
    redirect.setTextColour(previous)
    const text = parts.map(formatPart).join(" ")
    const hasCause = cause.reasons.length > 0
    if (text !== "" || !hasCause) Term.printUnsafe(redirect, text)
    if (hasCause) {
      if (colour) redirect.setTextColour(colours.red)
      Term.printUnsafe(redirect, Cause.pretty(cause))
      redirect.setTextColour(previous)
    }
  })

/** Replaces the default (console) logger with one that writes through the Term service. */
export const layer: Layer.Layer<never, never, Term.Term> = Logger.layer([
  Effect.map(Term.Term, (t) => make(t.redirect)),
])
