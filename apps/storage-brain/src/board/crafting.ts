import { formatAmount } from "../domain/amount.ts";
import type { Line } from "./segments.ts";
import { bar, fit, pad, seg } from "./lines.ts";
import { heading, pageOf, pagerLine, paginate, spread } from "./parts.ts";
import type { JobLine, Report } from "./report.ts";

const percent = (progress: number | undefined) =>
  progress === undefined ? "..." : `${Math.floor(progress * 100)}%`;

const jobLines = (job: JobLine, width: number): ReadonlyArray<Line> => {
  const amount = ` x${formatAmount(job.amount, job.kind)}`;
  const right = percent(job.progress);
  const by = job.by === undefined ? "" : ` ${job.by}`;

  return [
    spread(
      [seg(fit(job.name, width - amount.length - right.length - 1)), seg(amount, { fg: "lightGrey" })],
      [seg(right, { fg: "yellow" })],
      width,
    ),
    pad(
      [
        bar(
          Math.max(1, width - by.length - 1),
          job.progress ?? 0,
          job.by === undefined ? "lightBlue" : "lime",
        ),
        seg(" "),
        seg(by, { fg: "lightGrey" }),
      ],
      width,
    ),
  ];
};

const capacity = (report: Report): Line => {
  const snapshot = report.snapshot;

  if (snapshot?.cpus !== undefined) {
    const { busy, total } = snapshot.cpus;

    return [seg(`CPUs ${busy}/${total}`, { fg: busy >= total ? "orange" : "lightGrey" })];
  }

  return [seg(`${report.jobs.length} tasks`, { fg: "lightGrey" })];
};

/**
 * The crafting panel: every running job with its progress (green ones Storage Brain started,
 * with who asked), paged, then the jobs that finished or failed most recently.
 */
export const craftingPanel = (report: Report, page: number, width: number, height: number) => {
  const recentCount = Math.min(report.recent.length, Math.max(2, Math.floor(height / 4)));

  const recent: ReadonlyArray<Line> =
    recentCount === 0
      ? []
      : [
          [seg("")],
          heading("RECENT", [], width),
          ...report.recent
            .slice(0, recentCount)
            .map((line) => pad([seg(fit(line.text, width), { fg: line.tone })], width)),
        ];

  const jobsHeight = Math.max(2, height - 2 - recent.length);

  const pages = paginate(
    report.jobs.map((job) => jobLines(job, width)),
    jobsHeight,
  );

  const { index, lines = [] } = pageOf(pages, page);

  const jobs: ReadonlyArray<Line> =
    report.jobs.length === 0 ? [[seg("Nothing crafting.", { fg: "lightGrey" })]] : lines;

  const top: ReadonlyArray<Line> = [
    heading("CRAFTING", capacity(report), width),
    pad(pagerLine("crafting", index, pages.length), width),
    ...jobs,
  ];

  const gap = Math.max(0, height - top.length - recent.length);

  const filler: Array<Line> = [];

  while (filler.length < gap) {
    filler.push([]);
  }

  return [...top, ...filler, ...recent].map((line) => pad(line, width));
};
