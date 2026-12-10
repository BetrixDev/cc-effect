import { cardImage } from "@/lib/og-image";
import { siteDescription } from "@/lib/site";

export const alt = "Effect for CC: Tweaked Computers";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return cardImage({
    title: "Effect for CC: Tweaked Computers",
    description: siteDescription,
  });
}
