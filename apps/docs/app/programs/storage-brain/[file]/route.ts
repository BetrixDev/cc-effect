import { readFile } from "node:fs/promises";
import { join } from "node:path";

const app = join(process.cwd(), "..", "storage-brain");

const files = new Map([
  ["install.lua", join(app, "install.lua")],
  ["brain.lua", join(app, "dist", "main.lua")],
]);

export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
  return [...files.keys()].map((file) => ({ file }));
}

export async function GET(_req: Request, { params }: RouteContext<"/programs/storage-brain/[file]">) {
  const { file } = await params;

  const path = files.get(file);

  if (path === undefined) {
    return new Response(null, { status: 404 });
  }

  return new Response(await readFile(path), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
