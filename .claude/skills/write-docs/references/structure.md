# Structure: sidebar, icons, links, llms, build

The site is [Fumadocs](https://fumadocs.dev) on Next.js, in `apps/docs`. Its
APIs may differ from what you remember: read `apps/docs/AGENTS.md` and the
Fumadocs pages it links before changing anything beyond content.

## Sidebar: meta.json

Each folder under `apps/docs/content/docs/` has a `meta.json`. The root
`meta.json` lists the tabs in order. Keep them few: Core, one per mod
integration, then Programs.

```json
{ "pages": ["cc", "advanced-peripherals", "create", "programs"] }
```

A tab's `meta.json` has `"root": true`:

```json
{
  "title": "Core",
  "description": "Setup, runtime, turtles & UI",
  "icon": "Box",
  "root": true,
  "pages": ["getting-started", "index", "peripherals", "files", "turtles", "ui"]
}
```

A section inside a tab (`cc/turtles/`) has a `meta.json` with only its
`title` and `pages`.

Rules:

- **Order pages by reader concern**, in the order the reader meets them: the
  hub, the main capability, then the rest, with testing and troubleshooting
  last. A folder inside a section (`cc/peripherals/modem/`) has its own
  `meta.json` with its `title` and `pages`; `"..."` takes the rest
  alphabetically.
- **Name a section by what sets it apart.** The tab `description` is a few
  words a reader scans: "AP blocks & upgrades", "Ready-made for your world".
- **Icons are lucide names in PascalCase** (`Rocket`, `Box`, `Bot`, `Cpu`,
  `Package`), resolved by `lucideIconsPlugin` in `lib/source.ts`. Check the
  name exists in `lucide-react` before using it.
- **No orphans.** Every `.mdx` is listed in its folder's `pages` (or reached by
  `"..."`). A file missing from `pages` doesn't show in the sidebar.
- **Keep URLs stable.** A page's URL is its path under `content/docs`
  (`/docs/cc/turtles/pose`). When a page moves or is removed, add a redirect to
  `redirects()` in `apps/docs/next.config.ts`, the way `/docs/turtles/*`
  points at `/docs/cc/turtles/*`.

## Front matter

```yaml
---
title: Pose and navigation
description: "Know where the turtle is, survive reboots, find it with GPS, and send it to a position."
---
```

`title` is the page's H1; don't repeat it as `#` in the body. `description` is
one sentence of what the reader can do, shown under the title, in search and
in the OG image. Quote it when it holds a colon.

## Links

- Internal links are absolute: `/docs/<section>/<page>`, with `#anchor` for a
  heading (`/docs/cc/peripherals/modem#as-a-service`). Fumadocs slugs headings
  in lowercase with hyphens.
- Images go in `apps/docs/public/images/<page-or-program>/` and are linked as
  `/images/<…>.png`.
- External links go to the mod's own docs at the version we target
  (`https://docs.advanced-peripherals.de/0.7/`), CC: Tweaked's docs
  (`https://tweaked.cc`), or the project (`https://effect.website`).

## Components

`components/mdx.tsx` gives every page Fumadocs' default components without an
import: `Callout`, `Cards` and `Card`, plus code blocks and headings. Anything
else (`Tabs`, `Steps`, `Files`) needs an import from `fumadocs-ui/components/*`
and is a new convention: show the user first.

## llms

`/llms.txt`, `/llms-full.txt` and `/docs/<page>.md` are generated from the
content by `app/llms*` and `lib/source.ts`. Nothing to register by hand, but
they serve the processed markdown, so a page that reads well only because of a
component (a card grid, a screenshot) should still make sense as text.

## Build

From `apps/docs`:

```sh
bun run dev         # http://localhost:3000, hot reload, for looking at pages
bun run build       # next build: fails on bad MDX, bad front matter, bad meta.json
bun run typecheck   # next typegen && tsc
```

Run the build before committing any change that adds, moves or renames a page.
