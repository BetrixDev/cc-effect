---
name: write-docs
description: Write or rewrite pages on the cc-effect docs site (apps/docs, Fumadocs) at the house quality bar — a section hub that says what the game thing is before the package, peripheral and concept pages that open on what the block does in Minecraft and build up one capability per heading, whole runnable snippets checked against packages/*/src, terse player pages for Programs, and a sidebar (meta.json) ordered by reader concern. Use for "write the docs for X", "document the new package", "bring the turtle docs up to par", "/write-docs modem", "add a page for the Geo Scanner", "write player docs for <program>", or any docs overhaul.
---

# Write cc-effect docs

Adapted from Alchemy's `write-docs` skill
(github.com/alchemy-run/alchemy, `.agents/skills/write-docs`). Their docs teach
the platform first and the library second. Ours do the same with the game: a
reader who has never placed a Chat Box should leave its page knowing what the
block does in Minecraft, then how to drive it from an Effect program, in small
snippets that compile and run on a CC computer.

The arguments name the pages or sections (`turtles`, `advanced-peripherals
geo-scanner`, `programs storage-brain`, …). You own the pages, the `meta.json`
files, the build and the commits. Docs live in `apps/docs/content/docs/`:

| Tab                  | Folder                           | Reader                              |
| -------------------- | -------------------------------- | ----------------------------------- |
| Core                 | `cc/getting-started/`            | a developer with an empty directory |
|                      | `cc/` (runtime, peripherals, files) | a developer using `@cc-effect/cc` |
|                      | `cc/turtles/`                    | a developer using `@cc-effect/turtle` |
|                      | `cc/ui/`                         | a developer using `@cc-effect/ui`   |
| Advanced Peripherals | `advanced-peripherals/`          | a developer using `@cc-effect/advanced-peripherals` |
| Create               | `create/`                        | a developer using `@cc-effect/create` |
| Programs             | `programs/`                      | a **player** who will never read code |

Developer pages and player pages are written differently. Read
[page shapes](references/page-shapes.md) before writing either.

**Exemplars.** Read these before writing. They are the bar:

- `cc/turtles/index.mdx`: a package hub. What the package makes of the game thing,
  one whole program, then the shared ideas (directions, slots, errors, fibers).
- `advanced-peripherals/chat-box.mdx`: a peripheral page. One line on the block,
  a whole program, then one capability per `##`.
- `cc/turtles/pose.mdx`: a concept page that builds one idea at a time (where it
  starts, surviving reboots, GPS, going places).
- `advanced-peripherals/index.mdx`: a hub for many blocks, with a kind → block →
  page map and the errors, filters and events every page shares.
- `cc/getting-started/index.mdx`: a tutorial that shows the terminal the reader
  will see at each step.
- `programs/storage-brain/`: player docs. Setup, commands, fixes. Nothing else.

## The workflow

1. **Inventory.** List the section's pages and its `meta.json`, and the
   package's exports (`ls packages/<pkg>/src`, its `index.ts`, the JSDoc). Note
   every page that's stale, missing, or written about the code rather than the
   game.
2. **Map the game first.** Write down what the reader meets in Minecraft, in
   the order they meet it: the block or item, how it's attached (a side, a
   wired modem, a turtle upgrade), what it can do, what it reports, its events,
   then its limits (cooldowns, range, mod version). That order becomes the
   page's headings.
3. **Propose framing before writing it.** Page titles, the opening sentence of
   a hub, and new sidebar sections are judgment calls the user cares about. Post
   the proposed opening lines and the `meta.json` shape. Wait for feedback, then
   apply it exactly, including the user's own phrasings. For a new convention (a
   page shape, a component, a diagram), draft it on one page, run the dev server,
   show it, and roll it out only once the user likes it.
4. **Write the pages.** Hub first, then the pages it links. Follow
   [page shapes](references/page-shapes.md) and [voice](references/voice.md).
5. **Verify every claim and snippet against the source.** See
   [verification](references/verification.md). A wrong method name or an
   overstated capability is worse than a missing paragraph.
6. **Wire up structure.** `meta.json` entries, icons, cards, redirects. See
   [structure](references/structure.md).
7. **Visuals on purpose.** Player pages get in-game screenshots the user takes.
   The site has no diagram components yet; before drawing one, read
   [diagrams](references/diagrams.md) and get the user's agreement.
8. **Build, look, commit.** `bun run build` in `apps/docs`, then
   `scripts/check-links.sh` on every changed page, then look at the pages on
   the dev server (`scripts/screenshot.sh`). Commit after each coherent change
   with a `docs(<scope>):` subject. Small changes go straight to `main`; a new
   section or a rewrite of one gets a branch and a PR. Push only when asked.
9. **Iterate on feedback everywhere it applies**, not just on the page the
   user pointed at. When they flag one peripheral page, fix every peripheral
   page. Grep the docs for the rejected phrasing (see
   [verification](references/verification.md#sweep-for-rejected-phrasing)),
   and add the rule below so it isn't relearned.

## Rules

Rules marked *(Alchemy)* came from review of Alchemy's docs and carry over
unchanged in spirit. The rest came from review of these docs. Each was a
correction. Don't relearn them, and add a line here whenever the user corrects
something new.

- **Open on the game, not the package.** "A Chat Box sends messages to
  players' chat, shows them toasts, and hears everything said in chat." Then
  what the package gives you. Never open with "`@cc-effect/x` provides…" or
  "This package wraps…". *(Alchemy: the hub says what the platform is.)*
- **Never write about the page itself.** No "This page covers…", "In this
  section we'll…", "The rest of this page explains…". Open on the subject.
  *(Alchemy, rejected harder than repetition.)*
- **Player docs are short.** Pages under Programs cover setup, the commands,
  and fixes for common problems. No internals, no edge cases, no tour of what's
  on screen, no page about the UI. The first Storage Brain guide was cut from
  about 2,900 words over 7 pages to about 750 over 4 for being "too verbose";
  its monitor page was called "useless". Cut first.
- **Bun only.** The CLI and toolchain require Bun. Commands are `bun create
  cc-effect`, `bun add`, `bun run dev`, `bunx cc-effect`. Never npm, pnpm,
  yarn or `npx`, never package-manager tabs, and never "Node.js or Bun".
  Prerequisites say "[Bun](https://bun.sh) 1.3 or newer" (check
  `packages/create-cc-effect` and the CLI for the current minimum).
- **Every snippet with imports is a whole program** that ends in
  `CcRuntime.runMain(program)` (with `{ layer }` when it needs one). See
  [voice](references/voice.md#snippets).
- **Snippets must run under Lua, not just compile.** `Effect.filter` and
  `Effect.findFirst` misdispatch on Lua arrays: don't show them on a Lua
  table. Use `Effect.forEach` or a loop in `Effect.gen`. When in doubt, the
  `examples/` projects and the package's tests are what has actually run.
- **Say which mod version a page targets** when the mod changed under us
  (AP 0.7 vs 0.8), and what doesn't exist rather than leaving the reader to
  look: "AP 0.7 has no Redstone Integrator, so neither has a handle."
- **Absence is a value, inability is an error, and the docs say which.**
  `dig()` gives `false` when there's nothing to dig; `inspect` gives `None` for
  air; a full inventory fails with `InventoryFull`. Name the error tags a call
  can fail with, by cause.
- **Technical documentation, not news.** No download counts, mod history,
  "the most popular storage mod", or adjectives selling the feature. Keep a
  number only when it changes behaviour for the reader (a cooldown, a range,
  a fuel cost). *(Alchemy)*
- **No bias the code doesn't have.** Present ME and RS bridges, or wired and
  wireless modems, by what each is for, not with one as "the default".
  Recommend for a stated reason. *(Alchemy)*
- **Example names read as placeholders or as real game ids.** `my-base`,
  `Network`, `Chat`, `"minecraft:iron_ingot"`, `monitor_2`, `Steve`. Never a
  name that reads like a cc-effect feature the reader must learn. *(Alchemy)*
- **Show the snippet the section talks about.** A section that names a call,
  an option or an event shows it. *(Alchemy)*
- **Front matter with a colon is quoted**: `description: "Moves, digging: …"`.
  Fumadocs fails the build otherwise.
- **Core behaviour lives on core pages.** How `Peripheral.find`, `wrap`,
  `Peripheral.Service` and `PeripheralFailure` work belongs in Core and the AP
  hub. A peripheral page shows its own block and links there. Move anything
  worth keeping to the shared page rather than deleting it. *(Alchemy:
  provider pages are about the provider.)*
- **Few tabs: one per mod integration, plus Core and Programs.** Getting
  Started, the runtime, Turtle and UI are sections of the Core tab, not tabs
  of their own. A new first-party package goes under `cc/`; a package for
  another mod (AP, Create) gets a tab. Moving a section means redirects in
  `next.config.ts`.

## When you finish

Before you show the user anything:

- `bun run build` in `apps/docs` passes, and `scripts/check-links.sh` passes
  for every changed page.
- You looked at every changed page on the dev server, at desktop and phone
  width (`scripts/screenshot.sh`), and read the screenshots.
- `git diff` holds only the change you meant: no reflowed files, no changed
  line endings.

Tell the user what changed per section, what you verified (build, links,
screenshots, which snippets you traced to source or an example), which claims
you couldn't verify and so left out, and what you deliberately didn't change
and why. Offer the obvious next sweep when you found one.
