import { formatAmount, formatCount } from "../domain/amount.ts";
import { arrange } from "../domain/inventory.ts";
import type { SortKey } from "../domain/inventory.ts";
import { keyOf, kinds, plural } from "../domain/kinds.ts";
import type { Kind } from "../domain/kinds.ts";
import type { Line } from "./segments.ts";
import { fit, pad, seg } from "./lines.ts";
import { heading, pageOf, pagerLine, spread, tab } from "./parts.ts";
import type { Report } from "./report.ts";

/** How the storage list is shown: the kind's tab, the sort, and the page. */
export interface StorageView {
  readonly kind: Kind;
  readonly sort: SortKey;
  readonly descending: boolean;
  readonly page: number;
}

const sortLabels: ReadonlyArray<readonly [SortKey, string]> = [
  ["count", "Count"],
  ["name", "Name"],
  ["id", "ID"],
];

const arrow = (descending: boolean) => (descending ? "\u001f" : "\u001e");

const rateText = (rate: number | undefined, width: number): Line => {
  if (rate === undefined || Math.round(rate) === 0) {
    return [seg(" ".repeat(width))];
  }

  const text = `${rate > 0 ? "+" : "-"}${formatCount(Math.abs(Math.round(rate)))}`;

  return [seg(fit(text, width, "right"), { fg: rate > 0 ? "lime" : "red" })];
};

/**
 * The storage panel: tabs for each kind the network holds, sort buttons, the filter from `!show`,
 * then a page of resources with their counts and per-minute rates. `*` marks craftable ones.
 */
export const storagePanel = (report: Report, view: StorageView, width: number, height: number) => {
  const snapshot = report.snapshot;
  const available = kinds.filter((kind) => snapshot?.lists[kind] !== undefined);
  const kind = available.includes(view.kind) ? view.kind : "item";
  const filter = report.shown.filter;

  const entries = arrange(snapshot?.lists[kind] ?? [], {
    key: view.sort,
    descending: view.descending,
    filter,
  });

  const tabs: Line = available.flatMap((each) => [
    tab(plural(each), each === kind, { _tag: "Kind", kind: each }),
    seg(" "),
  ]);

  const sorts: Line = [
    seg("Sort ", { fg: "lightGrey" }),
    ...sortLabels.flatMap(([key, label]) => [
      tab(key === view.sort ? `${label} ${arrow(view.descending)}` : label, key === view.sort, {
        _tag: "Sort",
        key,
      }),
      seg(" "),
    ]),
  ];

  const countWidth = 7;
  const rateWidth = 6;
  const nameWidth = Math.max(4, width - countWidth - rateWidth - 3);

  const rows = entries.map((entry): Line => [
    seg(entry.craftable ? "*" : " ", { fg: "cyan" }),
    seg(fit(entry.name, nameWidth)),
    seg(" "),
    seg(fit(formatAmount(entry.count, kind), countWidth, "right")),
    seg(" "),
    ...rateText(report.rates.get(keyOf(kind, entry.id)), rateWidth),
  ]);

  const rowsHeight = Math.max(1, height - 5);
  const pages: Array<ReadonlyArray<Line>> = [];

  for (let start = 0; start < Math.max(1, rows.length); start += rowsHeight) {
    pages.push(rows.slice(start, start + rowsHeight));
  }

  const { index, lines = [] } = pageOf(pages, view.page);

  const filterText: Line =
    filter === ""
      ? [seg(`${entries.length} ${plural(kind).toLowerCase()}`, { fg: "lightGrey" })]
      : [seg(`filter: ${filter}`, { fg: "orange" })];

  const empty: ReadonlyArray<Line> =
    snapshot === undefined
      ? [[seg("Reading storage...", { fg: "lightGrey" })]]
      : entries.length === 0
        ? [[seg(filter === "" ? "Nothing stored." : `Nothing matches '${filter}'.`, { fg: "lightGrey" })]]
        : [];

  const body: ReadonlyArray<Line> = [
    heading("STORAGE", [], width),
    pad(tabs, width),
    pad(sorts, width),
    spread(filterText, pagerLine("storage", index, pages.length), width),
    pad(
      [
        seg(fit(" Name", nameWidth + 1), { fg: "lightGrey" }),
        seg(fit("Count", countWidth + 1, "right"), { fg: "lightGrey" }),
        seg(fit("/min", rateWidth + 1, "right"), { fg: "lightGrey" }),
      ],
      width,
    ),
    ...empty,
    ...lines,
  ];

  return body.map((line) => pad(line, width));
};
