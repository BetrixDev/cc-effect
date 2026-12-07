import { Raw } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { Reply } from "./admins.ts";
import { logTo } from "./state.ts";
import type { State } from "./state.ts";

const installer = "/brain/install.lua";

const absolute = (location: string, from: string) =>
  location.startsWith("/")
    ? `${from.slice(0, from.indexOf("/", from.indexOf("//") + 2))}${location}`
    : location;

const fetchText = (url: string, redirects: number): string => {
  const [response, reason] = http.get(url);

  if (response === undefined) {
    error(reason ?? "no response", 0);
  }

  const code = response.getResponseCode();
  const headers = response.getResponseHeaders();
  const text = response.readAll() ?? "";

  response.close();

  const location = headers.get("Location") ?? headers.get("location");

  if (code < 300 || code >= 400 || location === undefined) {
    return text;
  }

  if (redirects >= 5) {
    error("too many redirects", 0);
  }

  return fetchText(absolute(location, url), redirects + 1);
};

const download = (url: string) =>
  Raw.call(() => {
    const text = fetchText(url, 0);
    const [file] = fs.open(installer, "w");

    file?.write(text);

    file?.close();
  });

/**
 * `!update`: downloads the installer from the configured source and, a few seconds later (once
 * the reply is sent), runs it to fetch the latest Storage Brain and reboot. Settings, rules and
 * admins stay.
 */
export const updateCommand = (
  ref: SubscriptionRef.SubscriptionRef<State>,
): Effect.Effect<ReadonlyArray<Reply>> =>
  Effect.gen(function* () {
    const { config } = yield* SubscriptionRef.get(ref);
    const fetched = yield* Effect.result(download(`${config.source}/install.lua`));

    if (fetched._tag === "Failure") {
      return [{ text: `Couldn't download the installer: ${fetched.failure.message}`, tone: "red" }];
    }

    yield* logTo(ref, "updating: restarting in 3 seconds", "yellow");

    yield* Effect.forkDetach(
      Effect.andThen(
        Effect.sleep("3 seconds"),
        Raw.call(() => shell.run(installer, "update")),
      ),
    );

    return [{ text: "Updating: back in a moment.", tone: "green" }];
  });
