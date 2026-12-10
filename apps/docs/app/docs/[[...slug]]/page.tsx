import { source } from "@/lib/source";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";
import { notFound } from "next/navigation";
import { getMDXComponents } from "@/components/mdx";
import type { Metadata } from "next";
import { createRelativeLink } from "fumadocs-ui/mdx";
import { JsonLd } from "@/components/json-ld";
import { appName, getPageImageUrl, gitConfig } from "@/lib/shared";
import { siteUrl } from "@/lib/site";

export default async function Page(props: PageProps<"/docs/[[...slug]]">) {
  const params = await props.params;

  const page = source.getPage(params.slug);

  if (!page) {
    notFound();
  }

  const MDX = page.data.body;
  const markdownUrl = `${page.url}.md`;

  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <JsonLd data={structuredData(page)} />
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription className="mb-0">{page.data.description}</DocsDescription>
      <div className="flex flex-row gap-2 items-center border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover
          markdownUrl={markdownUrl}
          githubUrl={`https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/apps/docs/content/docs/${encodeURI(page.path)}`}
        />
      </div>
      <DocsBody>
        <MDX
          components={getMDXComponents({
            a: createRelativeLink(source, page),
          })}
        />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata(props: PageProps<"/docs/[[...slug]]">): Promise<Metadata> {
  const params = await props.params;

  const page = source.getPage(params.slug);

  if (!page) {
    notFound();
  }

  const image = {
    url: getPageImageUrl(page).url,
    width: 1200,
    height: 630,
    alt: page.data.title,
  };

  return {
    title: page.data.title,
    description: page.data.description,
    alternates: {
      canonical: page.url,
      types: {
        "text/markdown": `${page.url}.md`,
      },
    },
    openGraph: {
      type: "article",
      siteName: appName,
      locale: "en_US",
      url: page.url,
      title: page.data.title,
      description: page.data.description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: page.data.title,
      description: page.data.description,
      images: [image.url],
    },
  };
}

type Crumb = {
  "@type": "ListItem";
  position: number;
  name: string;
  item: string;
};

type TrailItem = {
  name: string;
  url: string;
};

type TreeNode = ReturnType<typeof source.getPageTree>["children"][number];

function folderTrail(nodes: Array<TreeNode>, url: string): Array<TrailItem> | undefined {
  for (const node of nodes) {
    if (node.type === "page" && node.url === url) {
      return [];
    }

    if (node.type !== "folder") {
      continue;
    }

    const inside = node.index?.url === url ? [] : folderTrail(node.children, url);

    if (inside !== undefined) {
      const indexUrl = node.index?.url ?? folderIndexUrl(node.children);

      const self =
        indexUrl !== undefined && typeof node.name === "string" ? [{ name: node.name, url: indexUrl }] : [];

      return [...self, ...inside];
    }
  }

  return undefined;
}

function folderIndexUrl(children: Array<TreeNode>): string | undefined {
  const index = children.find((child) => child.type === "page" && child.$id?.endsWith("index.mdx") === true);

  return index?.type === "page" ? index.url : undefined;
}

type DocsPageData = NonNullable<ReturnType<typeof source.getPage>>;

function structuredData(page: DocsPageData) {
  const folders = folderTrail(source.getPageTree().children, page.url) ?? [];

  const trail = new Map<string, string>();

  for (const item of [{ name: appName, url: "/" }, ...folders, { name: page.data.title, url: page.url }]) {
    trail.set(item.url, item.name);
  }

  const crumbs: Array<Crumb> = [...trail].map(([url, name], index) => ({
    "@type": "ListItem",
    position: index + 1,
    name,
    item: `${siteUrl}${url}`,
  }));

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        headline: page.data.title,
        description: page.data.description,
        url: `${siteUrl}${page.url}`,
        image: `${siteUrl}${getPageImageUrl(page).url}`,
        inLanguage: "en",
        isPartOf: { "@type": "WebSite", "@id": `${siteUrl}/#website`, name: appName, url: siteUrl },
      },
      { "@type": "BreadcrumbList", itemListElement: crumbs },
    ],
  };
}
