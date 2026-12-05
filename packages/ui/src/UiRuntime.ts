import { Events, Peripheral } from "@cc-effect/cc";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import type * as Component from "effect/ui/Component";
import * as Renderer from "effect/ui/Renderer";
import * as View from "effect/ui/View";
import { changedRows, render } from "./Cells.ts";
import type { Row } from "./Cells.ts";
import { layout, nodeAt } from "./Layout.ts";
import type { UiNode } from "./Layout.ts";
import { UiHost } from "./Ui.ts";
import type { Elements } from "./Ui.ts";
import type { PropValue } from "./Style.ts";

/** Where `run` draws: the computer's screen (the default), the first monitor, or a monitor by name. */
export interface RunOptions {
  readonly monitor?: true | string | undefined;
  readonly textScale?: number | undefined;
}

interface Target {
  readonly terminal: ITerminal;
  readonly presses: Stream.Stream<readonly [x: number, y: number]>;
  readonly resizes: Stream.Stream<unknown>;
}

const makeNode = (tag: string, text: string): UiNode => ({
  tag,
  text,
  props: {},
  parent: undefined,
  children: [],
  rect: { x: 1, y: 1, width: 0, height: 0 },
  handlers: {},
  dispatch: undefined,
});

const detach = (node: UiNode) => {
  const siblings = node.parent?.children;

  if (siblings !== undefined) {
    siblings.splice(siblings.indexOf(node), 1);
  }

  node.parent = undefined;
};

const isList: (value: unknown) => value is ReadonlyArray<unknown> = Array.isArray;

const toPropValue = (value: unknown): PropValue | undefined => {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (isList(value)) {
    const [first, second] = value;

    return typeof first === "number" && typeof second === "number" ? [first, second] : undefined;
  }

  return undefined;
};

const withProp = (props: Readonly<Record<string, PropValue>>, name: string, raw: unknown) => {
  const value = toPropValue(raw);
  const next = { ...props };

  if (value === undefined) {
    delete next[name];
  } else {
    next[name] = value;
  }

  return next;
};

/**
 * A host for `effect/ui` that keeps the tree as `UiNode`s and, at the end of every render, lays it
 * out on `terminal` and blits the rows that changed. `press` sends a `press` event to the innermost
 * element at a cell with a handler for it; `redraw` draws every row again (after a resize).
 */
export const makeHost = (terminal: ITerminal) => {
  const root = makeNode("root", "");
  let shown: ReadonlyArray<Row> | undefined;

  const draw = (full: boolean) => {
    const [width, height] = terminal.getSize();

    layout(root, width, height);

    const rows = render(root, width, height);

    for (const y of changedRows(full ? undefined : shown, rows)) {
      const row = rows[y];

      if (row !== undefined) {
        terminal.setCursorPos(1, y + 1);

        terminal.blit(row.text, row.fg, row.bg);
      }
    }

    shown = rows;
  };

  const host: Renderer.Host<UiNode> = {
    createElement: (tag) => makeNode(tag, ""),
    createText: (text) => makeNode("#text", text),
    setText: (node, text) => {
      node.text = text;
    },
    setAttr: (node, name, value) => {
      node.props = withProp(node.props, name, value);
    },
    setProp: (node, name, value) => {
      node.props = withProp(node.props, name, value);
    },
    insertBefore: (parent, node, ref) => {
      detach(node);

      node.parent = parent;

      const at = ref === undefined ? -1 : parent.children.indexOf(ref);

      if (at === -1) {
        parent.children.push(node);
      } else {
        parent.children.splice(at, 0, node);
      }
    },
    remove: detach,
    parentOf: (node) => node.parent,
    nextOf: (node) => {
      const siblings = node.parent?.children;

      return siblings === undefined ? undefined : siblings[siblings.indexOf(node) + 1];
    },
    setEvents: (node, handlers, dispatch) => {
      node.handlers = handlers;

      node.dispatch = dispatch;
    },
    elements: ["cc-ui"],
    controlled: new Set(),
    runsMounts: false,
    commit: () => {
      draw(false);
    },
  };

  const press = (x: number, y: number) => {
    for (let node = nodeAt(root, x, y); node !== undefined; node = node.parent) {
      const handler = node.handlers["press"];

      if (handler !== undefined && node.dispatch !== undefined) {
        node.dispatch("press", handler, { x, y });

        return;
      }
    }
  };

  return { root, host, press, redraw: () => draw(true) };
};

const position = ([, , x, y]: Events.CcEvent) => [Number(x), Number(y)] as const;

const computer: Effect.Effect<Target> = Effect.sync(() => ({
  terminal: term.current(),
  presses: Events.stream("mouse_click").pipe(Stream.map(position)),
  resizes: Events.stream("term_resize"),
}));

const isMonitor = (found: IPeripheral): found is MonitorPeripheral => "setTextScale" in found;

const namedMonitor = (name: string) =>
  Effect.suspend(() => {
    const found = peripheral.isPresent(name) ? peripheral.wrap(name) : undefined;

    return found !== undefined && isMonitor(found)
      ? Effect.succeed(found)
      : Effect.fail(new Peripheral.PeripheralNotFound({ type: "monitor" }));
  });

const monitorTarget = (choice: true | string, textScale: number) =>
  Effect.map(choice === true ? Peripheral.monitor : namedMonitor(choice), (monitor): Target => {
    const name = peripheral.getName(monitor);
    const own = ([, side]: Events.CcEvent) => side === name;

    monitor.setTextScale(textScale);

    return {
      terminal: monitor,
      presses: Events.stream("monitor_touch").pipe(Stream.filter(own), Stream.map(position)),
      resizes: Events.stream("monitor_resize").pipe(Stream.filter(own)),
    };
  });

const showFailure = (failure: { readonly cause: Cause.Cause<unknown> }) =>
  View.text(`crashed: ${Cause.pretty(failure.cause)}`);

/**
 * Mounts `component` on the computer's screen or a monitor and runs it: clicks (or touches) become
 * `press` events, and a resize redraws. Never completes; interrupt it (Ctrl+T under
 * `CcRuntime.runMain`) to unmount. A component that fails to start shows its failure instead.
 */
export const run = <Name extends string, Props, Model, Msg, Events, R, RP = never>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, Elements>,
  props: Component.PropsInput<Props, never, RP>,
  options?: RunOptions,
) =>
  Effect.gen(function* () {
    const target = yield* options?.monitor === undefined
      ? computer
      : monitorTarget(options.monitor, options.textScale ?? 1);

    const { root, host, press, redraw } = makeHost(target.terminal);

    target.terminal.setCursorBlink(false);

    yield* Renderer.mount(component, props, root, { fallback: showFailure }).pipe(
      Effect.provide(Layer.merge(Renderer.layer(host), Layer.succeed(UiHost, { vocabulary: "cc-ui" }))),
    );

    return yield* Stream.merge(
      target.presses.pipe(
        Stream.map(
          ([x, y]) =>
            () =>
              press(x, y),
        ),
      ),
      target.resizes.pipe(Stream.map(() => redraw)),
    ).pipe(
      Stream.runForEach((action) => Effect.sync(action)),
      Effect.andThen(Effect.never),
    );
  }).pipe(Effect.scoped);
