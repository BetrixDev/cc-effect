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
  | { readonly _tag: "AdminClaim"; readonly code: string }
  | { readonly _tag: "AdminPair" }
  | { readonly _tag: "AdminAdd"; readonly player: string }
  | { readonly _tag: "AdminRemove"; readonly player: string }
  | { readonly _tag: "AdminList" }
  | { readonly _tag: "ConfigShow" }
  | { readonly _tag: "ConfigSet"; readonly key: ConfigKey; readonly value: string }
  | { readonly _tag: "Update" };

/** A setting `!config` can change. */
export type ConfigKey = "dump" | "interval" | "range";

/** Who may run a command. */
export type Role = "anyone" | "admin" | "owner";

const roles: Readonly<Record<Command["_tag"], Role>> = {
  Help: "anyone",
  Info: "anyone",
  Find: "anyone",
  Rules: "anyone",
  Status: "anyone",
  AdminClaim: "anyone",
  AdminList: "anyone",
  Set: "admin",
  Unset: "admin",
  Pause: "admin",
  Craft: "admin",
  Cancel: "admin",
  Dump: "admin",
  Automation: "admin",
  Show: "admin",
  AdminPair: "owner",
  AdminAdd: "owner",
  AdminRemove: "owner",
  ConfigShow: "owner",
  ConfigSet: "owner",
  Update: "owner",
};

/** The role a command needs. */
export const roleFor = (command: Command): Role => roles[command._tag];

/** What parsing a chat message gave: a command, an error to show its sender, or not a command. */
export type Parsed =
  | { readonly _tag: "Command"; readonly command: Command }
  | { readonly _tag: "Invalid"; readonly message: string }
  | { readonly _tag: "NotCommand" };
