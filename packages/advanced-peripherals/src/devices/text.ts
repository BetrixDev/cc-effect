/** Minecraft's named text colors. */
type NamedColor =
  | "black"
  | "dark_blue"
  | "dark_green"
  | "dark_aqua"
  | "dark_red"
  | "dark_purple"
  | "gold"
  | "gray"
  | "dark_gray"
  | "blue"
  | "green"
  | "aqua"
  | "red"
  | "light_purple"
  | "yellow"
  | "white";

type Hex = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "a" | "b" | "c" | "d" | "e" | "f";

/** A text color: a named one, or `#rrggbb`. */
export type TextColor = NamedColor | `#${string}`;

/** A `&` formatting code: `&0` to `&f` are colors, `&k` to `&o` styles, `&r` resets. */
export type FormattingCode = `&${Hex | "k" | "l" | "m" | "n" | "o" | "r"}`;

/** What a click on a text component does. */
export type ClickEvent =
  | { readonly action: "open_url"; readonly value: string }
  | { readonly action: "run_command"; readonly value: `/${string}` }
  | { readonly action: "suggest_command"; readonly value: string }
  | { readonly action: "copy_to_clipboard"; readonly value: string }
  | { readonly action: "change_page"; readonly value: string };

/** What hovering over a text component shows. */
export type HoverEvent =
  | { readonly action: "show_text"; readonly contents: TextComponent }
  | {
      readonly action: "show_item";
      readonly contents: { readonly id: string; readonly count?: number | undefined };
    }
  | {
      readonly action: "show_entity";
      readonly contents: {
        readonly type: string;
        readonly id: string;
        readonly name?: TextComponent | undefined;
      };
    };

/** Style shared by every kind of text component. */
export interface TextStyle {
  readonly color?: TextColor | undefined;
  readonly bold?: boolean | undefined;
  readonly italic?: boolean | undefined;
  readonly underlined?: boolean | undefined;
  readonly strikethrough?: boolean | undefined;
  readonly obfuscated?: boolean | undefined;
  readonly font?: string | undefined;
  /** Text inserted into the chat box on shift-click. */
  readonly insertion?: string | undefined;
  readonly clickEvent?: ClickEvent | undefined;
  readonly hoverEvent?: HoverEvent | undefined;
  /** Components after this one, inheriting its style. */
  readonly extra?: ReadonlyArray<TextComponent> | undefined;
}

/**
 * Minecraft's JSON text: a string, a list (the first styles the rest), or a component with
 * `text`, a `translate` key, a `keybind` or a `selector`.
 */
export type TextComponent =
  | string
  | ReadonlyArray<TextComponent>
  | (TextStyle & { readonly text: string })
  | (TextStyle & {
      readonly translate: string;
      readonly with?: ReadonlyArray<TextComponent> | undefined;
      readonly fallback?: string | undefined;
    })
  | (TextStyle & { readonly keybind: string })
  | (TextStyle & { readonly selector: string; readonly separator?: TextComponent | undefined });
