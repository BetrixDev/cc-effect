import { kinds, plural } from "../domain/kinds.ts";
import { craftingPanel } from "./crafting.ts";
import type { Line, Section } from "./segments.ts";
import { bar, fit, pad, seg, widthOf } from "./lines.ts";
import { spread, tab } from "./parts.ts";
import type { Report } from "./report.ts";
import { rulesPanel } from "./rules.ts";
import { storagePanel } from "./storage.ts";
import type { StorageView } from "./storage.ts";

/** What the person at the monitor chose: the storage view, the other panels' pages, the section. */
export interface View {
  readonly storage: StorageView;
  readonly craftingPage: number;
  readonly rulesPage: number;
  readonly section: Section;
}

/** Items by count, most first, on the first pages. */
export const initialView: View = {
  storage: { kind: "item", sort: "count", descending: true, page: 0 },
  craftingPage: 0,
  rulesPage: 0,
  section: "storage",
};

/** Below this width the board shows one panel at a time. */
export const wideFrom = 100;

const percent = (used: number, total: number) => (total <= 0 ? 0 : used / total);

const header = (report: Report, width: number): Line => {
  const snapshot = report.snapshot;
  const title: Line = [seg(width >= 60 ? " STORAGE BRAIN " : " BRAIN ", { fg: "white", bg: "blue" })];
  const chunks: Array<Line> = [];

  for (const kind of kinds) {
    const usage = snapshot?.usage[kind];

    if (usage !== undefined && usage.total > 0) {
      const fill = percent(usage.used, usage.total);

      chunks.push([
        seg(`  ${plural(kind)} `, { bg: "blue" }),
        bar(8, fill, fill > 0.9 ? "red" : fill > 0.75 ? "orange" : "lime"),
        seg(` ${Math.round(fill * 100)}%`, { bg: "blue" }),
      ]);
    }
  }

  if (snapshot?.energy !== undefined && snapshot.energy.capacity > 0) {
    const fill = percent(snapshot.energy.stored, snapshot.energy.capacity);

    chunks.push([
      seg(`  Energy ${Math.round(fill * 100)}%`, { bg: "blue", fg: fill < 0.1 ? "red" : "white" }),
    ]);
  }

  if (snapshot?.cpus !== undefined) {
    chunks.push([seg(`  CPUs ${snapshot.cpus.busy}/${snapshot.cpus.total}`, { bg: "blue" })]);
  }

  const right: Line = [
    report.automation
      ? seg(" AUTO ", { bg: "green", fg: "white" })
      : seg(" PAUSED ", { bg: "orange", fg: "black" }),
    seg(` ${report.clock} `, { bg: "blue" }),
  ];

  const left = [...title];

  for (const chunk of chunks) {
    if (widthOf(left) + widthOf(chunk) + widthOf(right) + 1 <= width) {
      left.push(...chunk);
    }
  }

  return spread(pad(left, widthOf(left), "blue"), right, width).map((segment) =>
    segment._tag === "Text" && segment.bg === undefined ? { ...segment, bg: "blue" } : segment,
  );
};

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

const banners = (report: Report, width: number): ReadonlyArray<Line> => {
  const lines: Array<Line> = [];

  if (report.problem !== undefined) {
    lines.push(pad([seg(fit(` ! ${report.problem}`, width), { bg: "red", fg: "white" })], width, "red"));
  }

  if (report.pairing !== undefined) {
    const { code, role, expiresAt } = report.pairing;
    const who = role === "owner" ? "become the owner" : "become an admin";
    const wide = width >= 70;

    lines.push(
      pad(
        [
          seg(wide ? ` To ${who}, say in chat: ` : role === "owner" ? " Owner: " : " Admin: ", {
            bg: "yellow",
            fg: "black",
          }),
          seg(` !admin claim ${code} `, { bg: "black", fg: "yellow" }),
          seg(` ${clock(expiresAt - report.now)}`, { bg: "yellow", fg: "black" }),
        ],
        width,
        "yellow",
      ),
    );
  }

  return lines;
};

const footer = (report: Report, width: number, count: number): ReadonlyArray<Line> =>
  report.log
    .slice(0, count)
    .toReversed()
    .map((line) => pad([seg(fit(` ${line.text}`, width), { fg: line.tone, bg: "black" })], width));

const columns = (panels: ReadonlyArray<ReadonlyArray<Line>>, height: number): ReadonlyArray<Line> => {
  const rows: Array<Line> = [];

  for (let row = 0; row < height; row += 1) {
    rows.push(
      panels.flatMap((panel, index) => {
        const line = panel[row] ?? [];

        return index === 0 ? [...line] : [seg(" ", { bg: "grey" }), ...line];
      }),
    );
  }

  return rows;
};

const sections: ReadonlyArray<readonly [Section, string]> = [
  ["storage", "Storage"],
  ["crafting", "Crafting"],
  ["rules", "Rules"],
];

/**
 * The whole board for a `width` x `height` screen: a header, any banners (a problem, a pairing
 * code), the panels, and the latest log lines. From `wideFrom` columns the storage, crafting and
 * rules panels sit side by side; below it, tabs pick one.
 */
export const compose = (report: Report, view: View, width: number, height: number): ReadonlyArray<Line> => {
  const top = [header(report, width), ...banners(report, width)];
  const logLines = height >= 30 ? 2 : 1;
  const bodyHeight = Math.max(1, height - top.length - logLines);

  if (width >= wideFrom) {
    const storageWidth = Math.floor(width * 0.42);
    const craftingWidth = Math.floor((width - storageWidth) / 2) - 1;
    const rulesWidth = width - storageWidth - craftingWidth - 2;

    const body = columns(
      [
        storagePanel(report, view.storage, storageWidth, bodyHeight),
        craftingPanel(report, view.craftingPage, craftingWidth, bodyHeight),
        rulesPanel(report, view.rulesPage, rulesWidth, bodyHeight),
      ],
      bodyHeight,
    );

    return [...top, ...body, ...footer(report, width, logLines)].map((line) => pad(line, width));
  }

  const tabs = pad(
    sections.flatMap(([section, label]) => [
      tab(label, section === view.section, { _tag: "Section", section }),
      seg(" "),
    ]),
    width,
  );

  const panelHeight = Math.max(1, bodyHeight - 1);

  const panel =
    view.section === "storage"
      ? storagePanel(report, view.storage, width, panelHeight)
      : view.section === "crafting"
        ? craftingPanel(report, view.craftingPage, width, panelHeight)
        : rulesPanel(report, view.rulesPage, width, panelHeight);

  return [...top, tabs, ...columns([panel], panelHeight), ...footer(report, width, logLines)].map((line) =>
    pad(line, width),
  );
};
