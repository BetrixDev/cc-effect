import type { UiNode } from "../Layout.ts";
import type { PropValue } from "../Style.ts";

const attach = (node: UiNode, children: ReadonlyArray<UiNode>) => {
  for (const child of children) {
    child.parent = node;

    node.children.push(child);
  }

  return node;
};

/** An element node with props and children, as the host would build it. */
export const el = (
  tag: string,
  props: Readonly<Record<string, PropValue>>,
  ...children: ReadonlyArray<UiNode>
) =>
  attach(
    {
      tag,
      text: "",
      props,
      parent: undefined,
      children: [],
      rect: { x: 1, y: 1, width: 0, height: 0 },
      handlers: {},
      dispatch: undefined,
    },
    children,
  );

/** A text node. */
export const txt = (text: string): UiNode => ({ ...el("#text", {}), text });
