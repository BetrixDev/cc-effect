import type { Automata, EndAutomata, HusbandryAutomata, WeakAutomata } from "../src/index.ts";

declare const core: Automata;
declare const husbandry: HusbandryAutomata;

export const methods = {
  feedSoul: { weak: true, end: false, any: false },
  warp: { weak: false, end: true, husbandry: false },
  capture: { end: false, husbandry: true },
} satisfies {
  feedSoul: {
    weak: "feedSoul" extends keyof WeakAutomata ? true : false;
    end: "feedSoul" extends keyof EndAutomata ? true : false;
    any: "feedSoul" extends keyof Automata ? true : false;
  };
  warp: {
    weak: "warp" extends keyof WeakAutomata ? true : false;
    end: "warp" extends keyof EndAutomata ? true : false;
    husbandry: "warp" extends keyof HusbandryAutomata ? true : false;
  };
  capture: {
    end: "capture" extends keyof EndAutomata ? true : false;
    husbandry: "capture" extends keyof HusbandryAutomata ? true : false;
  };
};

export const placed = husbandry.place({ y: 1, anchor: "down", front: "north", text: "hi" });

// @ts-expect-error not a side
export const badPlaced = core.place({ anchor: "sideways" });
