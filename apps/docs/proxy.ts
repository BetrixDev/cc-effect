import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isMarkdownPreferred, rewritePath } from "fumadocs-core/negotiation";
import { docsRoute } from "@/lib/shared";

const docsMarkdown = rewritePath(`${docsRoute}{/*path}`, `/llms.mdx${docsRoute}{/*path}.md`);
const rewrittenByNextConfig = /\.(md|txt)$/;

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const result =
    isMarkdownPreferred(request) && !rewrittenByNextConfig.test(pathname) && docsMarkdown.rewrite(pathname);

  if (result !== false) {
    return NextResponse.rewrite(new URL(result, request.nextUrl), {
      headers: { Vary: "Accept" },
    });
  }

  return NextResponse.next();
}
