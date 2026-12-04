import * as Context from "effect/Context";
import * as Component from "effect/ui/Component";
import * as View from "effect/ui/View";
import type { BoxStyle, MeterStyle, TextStyle } from "./Style.ts";

/** What a `press` handler gets: the cell that was clicked or touched. */
export interface PressPayload {
  readonly x: number;
  readonly y: number;
}

interface Handlers {
  readonly press: PressPayload;
}

class Box<Msg, R = never> extends View.ContainerBuilder<Msg, R, Handlers> {
  declare readonly "~With"?: Box<Msg, R | this["~Add"]>;

  style(style: BoxStyle): this {
    return this.props(style);
  }
}

class Text<Msg, R = never> extends View.ContainerBuilder<Msg, R, Handlers> {
  declare readonly "~With"?: Text<Msg, R | this["~Add"]>;

  style(style: TextStyle): this {
    return this.props(style);
  }
}

class Meter<Msg, R = never> extends View.ElementBuilder<Msg, R, Handlers> {
  declare readonly "~With"?: Meter<Msg, R | this["~Add"]>;

  style(style: MeterStyle): this {
    return this.props(style);
  }

  value(value: number): this {
    return this.prop("value", value);
  }
}

interface Tags<Msg> {
  readonly box: View.Shorthand<Box<Msg>>;
  readonly text: View.Shorthand<Text<Msg>>;
  readonly button: View.Shorthand<Box<Msg>>;
  readonly meter: Meter<Msg>;
}

/** The service a CC host provides, which mounting a CC component requires. */
export class UiHost extends Context.Service<UiHost, { readonly vocabulary: "cc-ui" }>()(
  "@cc-effect/ui/UiHost",
) {}

/** The CC element vocabulary at the type level. */
export interface Elements extends View.Elements {
  readonly Tags: Tags<this["Msg"]>;
  readonly Host: UiHost;
}

/** The view helper's type, for reusable view functions outside a component. */
export type H<Msg> = View.WithTags<Msg, unknown, Elements>;

/**
 * The elements on `h`: `box` (a container), `text`, `button` (a row container with a grey
 * background and a cell of padding each side) and `meter` (a bar, `value` from 0 to 1). Each takes
 * `.style(...)`; any of them sends a message on `press` (a click on the computer, a touch on a
 * monitor).
 */
export const vocabulary: View.Vocabulary<Elements> = {
  name: "cc-ui",
  tags: {
    box: View.shorthand(new Box("box")),
    text: View.shorthand(new Text("text")),
    button: View.shorthand(new Box("button")),
    meter: new Meter("meter"),
  },
};

/** Defines a component with the CC vocabulary on `h`. */
export const component: Component.Define<Elements> = Component.withElements(vocabulary);
