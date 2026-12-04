import { CcRuntime, Events, Term } from "@cc-effect/cc";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Renderer from "effect/ui/Renderer";
import * as UiSchema from "effect/ui/UiSchema";
import * as View from "effect/ui/View";

class CcUiHost extends Context.Service<CcUiHost, { readonly vocabulary: "cc" }>()("CcUiHost") {}

interface PressPayload {
  readonly x: number;
  readonly y: number;
}

interface Handlers {
  readonly press: PressPayload;
}

type Tag<Msg> = View.Shorthand<View.ContainerBuilder<Msg, never, Handlers>>;

interface Tags<Msg> {
  readonly box: Tag<Msg>;
  readonly text: Tag<Msg>;
  readonly button: Tag<Msg>;
}

interface Elements extends View.Elements {
  readonly Tags: Tags<this["Msg"]>;
  readonly Host: CcUiHost;
}

const vocabulary: View.Vocabulary<Elements> = {
  name: "cc",
  tags: {
    box: View.shorthand(new View.ContainerBuilder("box")),
    text: View.shorthand(new View.ContainerBuilder("text")),
    button: View.shorthand(new View.ContainerBuilder("button")),
  },
};

interface CcNode {
  readonly tag: string;
  text: string;
  parent: CcNode | undefined;
  readonly children: Array<CcNode>;
  handlers: Readonly<Record<string, View.Handler<unknown, unknown>>>;
  dispatch: Renderer.Dispatch | undefined;
}

const node = (tag: string, text: string): CcNode => ({
  tag,
  text,
  parent: undefined,
  children: [],
  handlers: {},
  dispatch: undefined,
});

const detach = (child: CcNode) => {
  const siblings = child.parent?.children;

  if (siblings !== undefined) {
    siblings.splice(siblings.indexOf(child), 1);
  }

  child.parent = undefined;
};

const textOf = (n: CcNode): string => (n.tag === "#text" ? n.text : n.children.map(textOf).join(""));

const makeHost = (screen: ITerminal) => {
  const root = node("root", "");
  const rows: Array<CcNode> = [];

  const draw = () => {
    screen.setBackgroundColour(colours.black);

    screen.clear();

    rows.length = 0;

    const visit = (n: CcNode) => {
      if (n.tag === "text" || n.tag === "button") {
        rows.push(n);

        screen.setCursorPos(1, rows.length);

        screen.setBackgroundColour(n.tag === "button" ? colours.green : colours.black);

        screen.write(n.tag === "button" ? ` ${textOf(n)} ` : textOf(n));

        screen.setBackgroundColour(colours.black);
      } else {
        n.children.forEach(visit);
      }
    };

    visit(root);
  };

  const host: Renderer.Host<CcNode> = {
    createElement: (tag) => node(tag, ""),
    createText: (text) => node("#text", text),
    setText: (n, text) => {
      n.text = text;
    },
    setAttr: () => {},
    setProp: () => {},
    insertBefore: (parent, child, ref) => {
      detach(child);

      child.parent = parent;

      const at = ref === undefined ? -1 : parent.children.indexOf(ref);

      if (at === -1) {
        parent.children.push(child);
      } else {
        parent.children.splice(at, 0, child);
      }
    },
    remove: detach,
    parentOf: (n) => n.parent,
    nextOf: (n) => {
      const siblings = n.parent?.children;

      return siblings === undefined ? undefined : siblings[siblings.indexOf(n) + 1];
    },
    setEvents: (n, handlers, dispatch) => {
      n.handlers = handlers;
      n.dispatch = dispatch;
    },
    elements: ["cc"],
    controlled: new Set(),
    runsMounts: false,
    commit: draw,
  };

  const press = (x: number, y: number) => {
    const target = rows[y - 1];
    const handler = target?.handlers["press"];

    if (target?.dispatch !== undefined && handler !== undefined) {
      target.dispatch("press", handler, { x, y });
    }
  };

  return { root, host, press };
};

const Msg = UiSchema.TaggedEnum({ Increment: {} });

const Counter = Component.withElements(vocabulary)({
  name: "Counter",
  model: Schema.Struct({ count: Schema.Finite }),
  message: Msg,
}).make({
  init: () => ({ count: 0 }),
  update: {
    Increment: ($) => $.evolve({ count: (count) => count + 1 }),
  },
  view: (h, model) =>
    h.box(h.text(`Count: ${model.count}`), h.button("Add one").on("press", Msg.Increment())),
});

CcRuntime.runMain(
  Effect.gen(function* () {
    const screen = yield* Term.Term;
    const { root, host, press } = makeHost(screen.redirect);

    yield* Renderer.mount(Counter, {}, root).pipe(
      Effect.provide(Layer.merge(Renderer.layer(host), Layer.succeed(CcUiHost, { vocabulary: "cc" }))),
    );

    yield* Events.stream("mouse_click").pipe(
      Stream.runForEach(([, , x, y]) => Effect.sync(() => press(Number(x), Number(y)))),
    );
  }).pipe(Effect.scoped),
);
