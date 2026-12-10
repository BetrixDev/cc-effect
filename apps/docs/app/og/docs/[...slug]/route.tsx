import { source } from "@/lib/source";
import { notFound } from "next/navigation";
import { getPageImageUrl } from "@/lib/shared";
import { cardImage } from "@/lib/og-image";

export const revalidate = false;

export const dynamicParams = false;

const accents = new Map([
  ["cc", "#38bdf8"],
  ["advanced-peripherals", "#a78bfa"],
  ["create", "#fb923c"],
  ["programs", "#fbbf24"],
]);

function sectionName(slug: string) {
  const section = source
    .getPageTree()
    .children.find((node) => node.type === "folder" && node.$id === slug && typeof node.name === "string");

  return section?.type === "folder" && typeof section.name === "string" ? section.name : undefined;
}

export async function GET(_req: Request, { params }: RouteContext<"/og/docs/[...slug]">) {
  const { slug } = await params;

  const page = source.getPage(slug.slice(0, -1));

  if (!page) {
    notFound();
  }

  const section = page.slugs[0] ?? "";

  return cardImage({
    title: page.data.title,
    description: page.data.description,
    section: sectionName(section),
    accent: accents.get(section),
  });
}

export function generateStaticParams() {
  return source.getPages().map((page) => ({
    lang: page.locale,
    slug: getPageImageUrl(page).segments,
  }));
}
