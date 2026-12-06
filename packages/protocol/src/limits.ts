/** Bumped on any breaking change to the wire format; agents send it in `Hello`. */
export const PROTOCOL_VERSION = 1;

/** Header the dev CLI sends on every relay request, so the relay can refuse a CLI it cannot serve. */
export const PROTOCOL_HEADER = "cc-effect-protocol";

/** Max payload per websocket frame sent to agents (CC's default cap is 128 KiB). */
export const MAX_FRAME_BYTES = 64 * 1024;

/** Websocket close code: another connection with the same role and id took this one's place. */
export const CLOSE_REPLACED = 4000;

/** Websocket close code: the session was deleted; reconnecting will not help. */
export const CLOSE_SESSION_DELETED = 4001;
