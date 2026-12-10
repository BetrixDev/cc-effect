import { siteUrl } from "./site";

export type OgTag = {
  key: string;
  content: string;
};

export type OgReport = {
  status: number;
  title: string | undefined;
  tags: Array<OgTag>;
};

const entities = new Map([
  ["&amp;", "&"],
  ["&quot;", '"'],
  ["&#x27;", "'"],
  ["&#39;", "'"],
  ["&lt;", "<"],
  ["&gt;", ">"],
]);

function decode(text: string) {
  return text.replaceAll(/&(?:amp|quot|#x27|#39|lt|gt);/g, (entity) => entities.get(entity) ?? entity);
}

function readTag(element: string, origin: string): OgTag | undefined {
  const attributes = new Map<string, string>();

  for (const match of element.matchAll(/([\w:-]+)="([^"]*)"/g)) {
    attributes.set(match[1] ?? "", decode(match[2] ?? ""));
  }

  const key = attributes.get("property") ?? attributes.get("name");
  const content = attributes.get("content");

  if (key === undefined || content === undefined) {
    return undefined;
  }

  return { key, content: content.replaceAll(siteUrl, origin) };
}

export async function readOgReport(origin: string, path: string): Promise<OgReport> {
  const response = await fetch(`${origin}${path}`, {
    headers: { accept: "text/html", "user-agent": "Discordbot/2.0 (og preview)" },
    cache: "no-store",
  });

  const html = await response.text();

  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];

  const tags = [...html.matchAll(/<meta\s[^>]*>/g)].flatMap((match) => {
    const tag = readTag(match[0], origin);

    return tag === undefined ? [] : [tag];
  });

  return { status: response.status, title: title === undefined ? undefined : decode(title), tags };
}

export function tagValue(report: OgReport, key: string) {
  return report.tags.find((tag) => tag.key === key)?.content;
}
