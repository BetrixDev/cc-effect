import { formatAmount } from "../domain/amount.ts";
import type { Status } from "../domain/status.ts";
import type { Colour, Line } from "./segments.ts";
import { bar, fit, pad, seg } from "./lines.ts";
import { heading, pageOf, pagerLine, paginate, spread } from "./parts.ts";
import type { Report, RuleLine } from "./report.ts";

const badges: Readonly<Record<Status["_tag"], readonly [label: string, bg: Colour, fg: Colour]>> = {
  Ok: [" OK  ", "green", "white"],
  Crafting: ["CRAFT", "yellow", "black"],
  Low: [" LOW ", "red", "white"],
  Over: ["OVER ", "magenta", "white"],
  Blocked: ["OVER!", "red", "yellow"],
  Paused: ["PAUSE", "grey", "lightGrey"],
};

const bounds = ({ rule }: RuleLine) => {
  const goal = rule.goal === undefined ? undefined : formatAmount(rule.goal, rule.kind);
  const limit = rule.limit === undefined ? undefined : formatAmount(rule.limit, rule.kind);

  if (goal !== undefined && limit !== undefined) {
    return `${goal}-${limit}`;
  }

  return goal === undefined ? `max ${limit ?? "?"}` : `min ${goal}`;
};

const detail = (line: RuleLine, width: number): ReadonlyArray<Line> => {
  const { status, rule } = line;
  const indent = seg("      ");

  switch (status._tag) {
    case "Low":
      return [pad([indent, seg(fit(status.reason, width - 6), { fg: "orange" })], width)];
    case "Crafting": {
      const text = ` ${formatAmount(status.amount, rule.kind)}`;

      return [
        pad(
          [
            indent,
            bar(Math.max(1, width - 6 - text.length), status.progress ?? 0, "yellow"),
            seg(text, { fg: "lightGrey" }),
          ],
          width,
        ),
      ];
    }
    case "Over":
      return [
        pad(
          [
            indent,
            seg(fit(`dumping ${formatAmount(status.excess, rule.kind)}`, width - 6), { fg: "magenta" }),
          ],
          width,
        ),
      ];
    case "Blocked":
      return [
        pad(
          [
            indent,
            seg(fit(`${status.reason}: ${formatAmount(status.excess, rule.kind)} over`, width - 6), {
              fg: "red",
            }),
          ],
          width,
        ),
      ];
    default:
      return [];
  }
};

const ruleLines = (line: RuleLine, width: number): ReadonlyArray<Line> => {
  const [label, bg, fg] = badges[line.status._tag];
  const right = `${formatAmount(line.count, line.rule.kind)} ${bounds(line)}`;

  return [
    spread([seg(label, { bg, fg }), seg(" "), seg(line.name)], [seg(right, { fg: "lightGrey" })], width),
    ...detail(line, width),
  ];
};

const tally = (rules: ReadonlyArray<RuleLine>): Line => {
  const count = (tag: Status["_tag"]) => rules.filter((rule) => rule.status._tag === tag).length;

  const parts: ReadonlyArray<readonly [number, string, Colour]> = [
    [count("Ok"), "ok", "lime"],
    [count("Crafting"), "craft", "yellow"],
    [count("Low"), "low", "red"],
    [count("Over") + count("Blocked"), "over", "magenta"],
    [count("Paused"), "paused", "lightGrey"],
  ];

  return parts
    .filter(([amount]) => amount > 0)
    .flatMap(([amount, label, colour]) => [seg(` ${amount} ${label}`, { fg: colour })]);
};

/** The rules panel: every rule, most urgent first, with its status badge, count and bounds. */
export const rulesPanel = (report: Report, page: number, width: number, height: number) => {
  const pages = paginate(
    report.rules.map((line) => ruleLines(line, width)),
    Math.max(1, height - 2),
  );

  const { index, lines = [] } = pageOf(pages, page);

  const body: ReadonlyArray<Line> =
    report.rules.length === 0
      ? [
          [seg("No rules yet. In chat:", { fg: "lightGrey" })],
          [seg(" !item set stone goal 5k", { fg: "white" })],
          [seg(" !help", { fg: "white" })],
        ]
      : lines;

  return [
    heading("RULES", tally(report.rules), width),
    pad(pagerLine("rules", index, pages.length), width),
    ...body,
  ].map((line) => pad(line, width));
};
