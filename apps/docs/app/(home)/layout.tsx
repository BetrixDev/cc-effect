import { HomeLayout } from "fumadocs-ui/layouts/home";
import type { LinkItemType } from "fumadocs-ui/layouts/shared";
import { baseOptions } from "@/lib/layout.shared";

const links: Array<LinkItemType> = [
  { text: "Getting Started", url: "/docs/cc/getting-started", active: "nested-url" },
  { text: "Building UIs", url: "/docs/cc/ui", active: "nested-url" },
  { text: "Peripherals", url: "/docs/cc/peripherals", active: "nested-url" },
  { text: "Turtles", url: "/docs/cc/turtles", active: "nested-url" },
];

export default function Layout({ children }: LayoutProps<"/">) {
  const base = baseOptions();

  return (
    <HomeLayout {...base} links={links} nav={{ ...base.nav, transparentMode: "always" }} className="dark">
      {children}
    </HomeLayout>
  );
}
