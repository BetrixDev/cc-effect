import type { ThrottleRate } from "./throttle.ts";

/** Most computers one session holds at once; the next one is refused until another leaves. */
export const MAX_AGENTS_PER_SESSION = 64;

/** Largest frame the relay reads from any socket; bigger ones are dropped before decoding. */
export const MAX_INBOUND_FRAME_BYTES = 256 * 1024;

/** CC:Tweaked's default `http.websocket_message` cap: no frame to an agent may be larger. */
export const CC_MAX_FRAME_BYTES = 128 * 1024;

/** A session nobody has connected to for this long is deleted, and its computers must be set up again. */
export const SESSION_IDLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** A computer: enough for a chatty program's logs, not for a print loop. */
export const AGENT_RATE: ThrottleRate = { burst: 200, perSecond: 50 };

/** The dev CLI: a multi-megabyte bundle in 16 KiB chunks, pushed again on every save. */
export const DEV_RATE: ThrottleRate = { burst: 400, perSecond: 100 };
