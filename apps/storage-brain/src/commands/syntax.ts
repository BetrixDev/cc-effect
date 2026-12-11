import type { Kind } from "../domain/kinds.ts";

/** A rule field a command can change or clear. */
export type Field = "goal" | "limit" | "batch";

/** A command, as parsed from chat. Resource ids are as typed; they are resolved when run. */
export type Command =
  | { readonly _tag: "Help"; readonly topic: string | undefined }
  | {
      readonly _tag: "Set";
      readonly kind: Kind;
      readonly token: string;
      readonly changes: ReadonlyArray<{ readonly field: Field; readonly value: number | undefined }>;
    }
  | { readonly _tag: "Unset"; readonly kind: Kind; readonly token: string; readonly field: Field | undefined }
  | { readonly _tag: "Pause"; readonly kind: Kind; readonly token: string; readonly paused: boolean }
  | { readonly _tag: "Info"; readonly kind: Kind; readonly token: string }
  | { readonly _tag: "Craft"; readonly kind: Kind; readonly token: string; readonly amount: number }
  | { readonly _tag: "Cancel"; readonly kind: Kind; readonly token: string }
  | { readonly _tag: "Dump"; readonly kind: Kind; readonly token: string; readonly amount: number | "all" }
  | { readonly _tag: "Find"; readonly kind: Kind; readonly text: string }
  | { readonly _tag: "Rules"; readonly page: number }
  | { readonly _tag: "Status" }
  | { readonly _tag: "Automation"; readonly on: boolean }
  | { readonly _tag: "Show"; readonly kind: Kind | undefined; readonly filter: string }
  | { readonly _tag: "ConfigShow" }
  | { readonly _tag: "ConfigSet"; readonly key: ConfigKey; readonly value: string }
  | { readonly _tag: "Update" };

/** A setting `!config` can change. */
export type ConfigKey = "dump" | "interval" | "range";

const looks: ReadonlySet<Command["_tag"]> = new Set([
  "Help",
  "Info",
  "Find",
  "Rules",
  "Status",
  "ConfigShow",
]);

/** Whether a command changes something (rather than only looking), so `range` applies to it. */
export const changes = (command: Command): boolean => !looks.has(command._tag);

/** What parsing a chat message gave: a command, an error to show its sender, or not a command. */
export type Parsed =
  | { readonly _tag: "Command"; readonly command: Command }
  | { readonly _tag: "Invalid"; readonly message: string }
  | { readonly _tag: "NotCommand" };
