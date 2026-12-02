import * as Schema from "effect/Schema";

/** CC computer id (`os.getComputerID()`). */
export const ComputerId = Schema.Int.pipe(Schema.brand("ComputerId"));

export type ComputerId = typeof ComputerId.Type;

/** Which kind of CC computer an agent runs on. */
export const ComputerKind = Schema.Literals(["computer", "turtle", "pocket", "command"]);

export type ComputerKind = typeof ComputerKind.Type;

/** Relay session id; public, unlike the session's tokens. */
export const SessionId = Schema.String.pipe(Schema.brand("SessionId"));

export type SessionId = typeof SessionId.Type;
