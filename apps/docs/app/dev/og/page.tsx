import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { OgReport } from "@/lib/og-tags";
import { readOgReport, tagValue } from "@/lib/og-tags";
import { source } from "@/lib/source";

export const metadata: Metadata = {
  title: "Open Graph preview",
  robots: { index: false, follow: false },
};

const required = ["og:title", "og:description", "og:image", "og:url", "twitter:card"];

function warnings(report: OgReport) {
  const found = required.flatMap((key) => (tagValue(report, key) === undefined ? [`Missing ${key}`] : []));
  const title = tagValue(report, "og:title") ?? "";
  const description = tagValue(report, "og:description") ?? "";

  if (title.length > 70) {
    found.push(`og:title is ${title.length} characters; cards usually cut it near 70`);
  }

  if (description.length > 200) {
    found.push(`og:description is ${description.length} characters; cards usually cut it near 200`);
  }

  if (report.status !== 200) {
    found.push(`The route answered ${report.status}`);
  }

  return found;
}

function Card({ report, origin }: { report: OgReport; origin: string }) {
  const image = tagValue(report, "og:image");
  const url = tagValue(report, "og:url") ?? origin;

  return (
    <div className="max-w-xl overflow-hidden rounded-xl border bg-fd-card">
      {image === undefined ? (
        <div className="flex aspect-[1200/630] items-center justify-center bg-fd-muted text-sm text-fd-muted-foreground">
          No og:image
        </div>
      ) : (
        <img
          src={image}
          alt={tagValue(report, "og:image:alt") ?? ""}
          className="aspect-[1200/630] w-full object-cover"
        />
      )}
      <div className="flex flex-col gap-1 p-4">
        <span className="text-xs uppercase tracking-wide text-fd-muted-foreground">
          {tagValue(report, "og:site_name") ?? new URL(url).host}
        </span>
        <span className="font-semibold">{tagValue(report, "og:title") ?? report.title ?? "No title"}</span>
        <span className="line-clamp-3 text-sm text-fd-muted-foreground">
          {tagValue(report, "og:description") ?? tagValue(report, "description") ?? "No description"}
        </span>
      </div>
    </div>
  );
}

export default async function OgPreviewPage(props: PageProps<"/dev/og">) {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  const { path } = await props.searchParams;

  const selected = typeof path === "string" && path.startsWith("/") ? path : "/";

  const origin = `http://${(await headers()).get("host") ?? "localhost:3000"}`;

  const report = await readOgReport(origin, selected);

  const routes = ["/", ...source.getPages().map((page) => page.url)];

  const problems = warnings(report);

  return (
    <main className="mx-auto flex w-full max-w-6xl gap-8 p-6 max-md:flex-col">
      <nav className="flex shrink-0 flex-col gap-0.5 text-sm md:max-h-[calc(100vh-3rem)] md:w-64 md:overflow-y-auto">
        {routes.map((route) => (
          <Link
            key={route}
            href={{ query: { path: route } }}
            className={`truncate rounded-md px-2 py-1 hover:bg-fd-accent ${route === selected ? "bg-fd-accent font-medium" : "text-fd-muted-foreground"}`}
          >
            {route}
          </Link>
        ))}
      </nav>
      <section className="flex min-w-0 flex-1 flex-col gap-6">
        <h1 className="text-xl font-semibold">{selected}</h1>
        <Card report={report} origin={origin} />
        {problems.length > 0 && (
          <ul className="list-disc pl-5 text-sm text-amber-600 dark:text-amber-400">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        )}
        <table className="w-full text-left text-sm">
          <tbody>
            {report.tags.map((tag, index) => (
              <tr key={`${tag.key}-${index}`} className="border-b align-top">
                <td className="py-1.5 pr-4 font-mono text-xs whitespace-nowrap text-fd-muted-foreground">
                  {tag.key}
                </td>
                <td className="py-1.5 break-all">{tag.content}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
