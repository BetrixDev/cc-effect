import { HomeLayout } from "fumadocs-ui/layouts/home";
import type { LinkItemType } from "fumadocs-ui/layouts/shared";
import { baseOptions } from "@/lib/layout.shared";

const links: Array<LinkItemType> = [
  { text: "Modem RPC", url: "/docs/cc/peripherals/modem", active: "nested-url" },
  { text: "Turtles", url: "/docs/cc/turtles", active: "nested-url" },
  { text: "Advanced Peripherals", url: "/docs/advanced-peripherals", active: "nested-url" },
  { text: "Programs", url: "/docs/programs", active: "nested-url" },
  { type: "button", text: "Get started", url: "/docs/cc/getting-started", secondary: true },
];

export default function Layout({ children }: LayoutProps<"/">) {
  const base = baseOptions();

  return (
    <HomeLayout {...base} links={links} nav={{ ...base.nav, transparentMode: "always" }} className="dark">
      {children}
    </HomeLayout>
  );
}
