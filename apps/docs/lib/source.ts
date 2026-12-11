import { llms, loader } from "fumadocs-core/source";
import type { LoaderPlugin } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";
import { docsRoute } from "./shared";
import { defineDocs } from "fumadocs-mdx/macro";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { createElement } from "react";

const docs = defineDocs({
  dir: "content/docs",
  docs: {
    schema: pageSchema,
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});

const imageIcon = <T extends { icon?: unknown }>(node: T): T => {
  if (typeof node.icon === "string" && node.icon.startsWith("/")) {
    node.icon = createElement("img", {
      src: node.icon,
      alt: "",
      style: { imageRendering: "pixelated", width: "100%", height: "100%" },
    });
  }

  return node;
};

const imageIconsPlugin: LoaderPlugin = {
  name: "cc-effect:image-icons",
  transformPageTree: { file: imageIcon, folder: imageIcon, separator: imageIcon },
};

export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  plugins: [imageIconsPlugin, lucideIconsPlugin()],
});

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})

${await page.data.getText("processed")}`,
});
