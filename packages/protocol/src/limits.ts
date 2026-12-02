/** Bumped on any breaking change to the wire format; agents send it in `Hello`. */
export const PROTOCOL_VERSION = 1;

/** Max payload per websocket frame sent to agents (CC's default cap is 128 KiB). */
export const MAX_FRAME_BYTES = 64 * 1024;
