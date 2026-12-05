import type { ChatBox, TextComponent } from "../src/index.ts";

declare const chat: ChatBox;

export const component: TextComponent = [
  { text: "Stock: ", color: "gold", bold: true },
  { text: "128", color: "#55ff55", hoverEvent: { action: "show_text", contents: "in the ME system" } },
  { translate: "item.minecraft.iron_ingot" },
];

// @ts-expect-error not a Minecraft text color
export const badColor: TextComponent = { text: "hi", color: "orange" };

// @ts-expect-error run_command takes a command starting with a slash
export const badClick: TextComponent = { text: "hi", clickEvent: { action: "run_command", value: "say hi" } };

export const told = chat.tell("Steve", "hi", { range: 16, bracketColor: "&6&l" });

// @ts-expect-error a component told to one player can't be limited by range
export const toldComponent = chat.tell("Steve", { text: "hi" }, { range: 16 });

// @ts-expect-error not a formatting code
export const badCode = chat.say("hi", { bracketColor: "&z" });
