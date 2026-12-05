import { docsLlms } from "@/lib/source";

export const revalidate = false;
export const dynamicParams = false;

const servedByOwnRoute = /^\/llms(-full)?\.txt$/;

export async function GET(_req: Request, { params }: RouteContext<"/llms.mdx/[...path]">) {
  const { path } = await params;

  return (await docsLlms.serve(`/${path.join("/")}`)) ?? new Response(null, { status: 404 });
}

export async function generateStaticParams() {
  const files = await docsLlms.files();

  return files
    .filter((file) => !servedByOwnRoute.test(file))
    .map((file) => ({ path: decodeURI(file).slice(1).split("/") }));
}
