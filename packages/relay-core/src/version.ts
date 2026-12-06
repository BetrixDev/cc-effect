import { PROTOCOL_VERSION } from "@cc-effect/protocol";
import * as Option from "effect/Option";

/** Oldest dev protocol the relay still serves; raise it when a wire change drops support for old CLIs. */
export const MIN_DEV_PROTOCOL = 1;

/**
 * Checks the protocol a dev CLI announced in its `cc-effect-protocol` header. `None` when the relay
 * serves it, otherwise the reason to show the user.
 */
export const devProtocolProblem = (header: string | undefined) => {
  const version = Number(header);

  if (header === undefined || !Number.isInteger(version)) {
    return Option.some("this relay needs a newer cc-effect CLI: update @cc-effect/cli");
  }

  if (version < MIN_DEV_PROTOCOL) {
    return Option.some(
      `this CLI speaks relay protocol ${version}, the relay needs ${MIN_DEV_PROTOCOL} or newer: update @cc-effect/cli`,
    );
  }

  if (version > PROTOCOL_VERSION) {
    return Option.some(
      `this CLI speaks relay protocol ${version}, newer than the relay's ${PROTOCOL_VERSION}: the relay is behind, try again later or pass --local`,
    );
  }

  return Option.none<string>();
};
