import { source } from "@/lib/source";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import type { LayoutTab } from "fumadocs-ui/layouts/shared";
import type { CSSProperties } from "react";
import { baseOptions } from "@/lib/layout.shared";

const tabColors: Record<string, string> = {
  "getting-started": "var(--color-orange-500)",
  cc: "var(--color-sky-500)",
  turtles: "var(--color-emerald-500)",
  "advanced-peripherals": "var(--color-violet-500)",
};

function colorTab(tab: LayoutTab): LayoutTab {
  const section = tab.url.split("/")[2] ?? "";
  const color = tabColors[section] ?? "var(--color-fd-foreground)";

  return {
    ...tab,
    icon: (
      <div
        className="size-full rounded-md text-(--tab-color) [&_svg]:size-full max-md:border max-md:bg-(--tab-color)/10 max-md:p-1.5"
        style={{ "--tab-color": color } as CSSProperties}
      >
        {tab.icon}
      </div>
    ),
    props: {
      className: "[&_p:first-child]:text-[0.8125rem] [&_p:last-child]:text-xs",
    },
  };
}

export default function Layout({ children }: LayoutProps<"/docs">) {
  return (
    <DocsLayout tree={source.getPageTree()} tabs={{ transform: colorTab }} {...baseOptions()}>
      {children}
    </DocsLayout>
  );
}
