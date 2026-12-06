import { PROTOCOL_HEADER, PROTOCOL_VERSION } from "@cc-effect/protocol";

/** The hosted relay `cc-effect dev` uses unless `--local`, `--relay` or `CC_EFFECT_RELAY` says otherwise. */
export const DEFAULT_RELAY_URL = "https://relay.cc-effect.dev";

/** Headers every dev request to a relay carries. */
export const devHeaders = { [PROTOCOL_HEADER]: String(PROTOCOL_VERSION) } as const;
