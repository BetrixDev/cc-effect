# Verification

Every method name, option, error tag, event and capability claim in the docs is
checked against the source before it ships. Most corrections on Alchemy's docs
were confident claims that turned out wrong, and a reader here can't see the
mistake until they're standing in a world with a program that doesn't work.

## Check snippets against the package

For each snippet, open what it uses in `packages/<pkg>/src/` and confirm:

- **The export and its path**: `Peripheral.find(ChatBox)`, `Turtle.layer`,
  `Pose.layer({ file })`, `ModemRpc` from `@cc-effect/cc`. Read the package's
  `index.ts` for what's exported, and from where.
- **Method and option names and shapes**: `turtle.place("front", { item })`,
  not `placeItem`; `refuel({ until })`; whether a member is an `Effect`
  (`turtle.list`, no call) or a function (`turtle.find(...)`).
- **What it gives and how it fails**: the return type (`Option<Block>`,
  `boolean`, a count) and the error tags in its signature. Name only tags that
  are really in the union.
- **The JSDoc examples** on the export. Prefer their shapes over inventing
  your own.
- **Effect APIs** against Effect's own docs in
  `packages/cc/node_modules/effect/ai-docs`, not memory: this repo is on
  Effect 4, which renamed and moved a lot.
- **Tested code first**: the `examples/*` projects, the package tests
  (`TurtleSim` for turtles) and `apps/storage-brain`. These have actually run.
  When a page needs code that nothing has run, add it to an example and run it
  (in the headless runner, or ask the user to try it in a world) before
  documenting it.
- **Typecheck a snippet you're unsure of**: paste it into an example's
  `src/main.ts` and run `bun run typecheck` there, then revert.

## Check claims against the game and the mod

- **Mod behaviour** (cooldowns, ranges, what a method returns when a player is
  offline, events and who receives them) comes from the wrapper's code and the
  mod's docs at the version we target. When the two disagree, the wrapper wins
  and the page says what the reader sees.
- **Version differences** come from the code that checks them (the AP 0.7/0.8
  checks in `packages/advanced-peripherals`). Don't claim a block works on a
  version nobody checked.
- **What has been tried in a world.** Some packages have only run in the
  headless CC runner. Don't write "works on a turtle" or "tested in game" about
  those; describe what the code does. Ask the user when you can't tell.
- **CLI behaviour and output** (`cc-effect dev`, `build --upload`, relays,
  session files) comes from `apps/cli` and `packages/toolchain`, and printed
  output is copied from a real run, trimmed.
- **Don't promise what the code doesn't do.** When the source doesn't support
  a claim, soften it to what's true, or cut it, and tell the user.
- **Player-page claims** (setup blocks, commands, statuses, install URL) come
  from the program's source in `apps/<program>` and its installer route in
  `apps/docs/app/programs/`.

## Check the built site

```sh
cd apps/docs && bun run build
.claude/skills/write-docs/scripts/check-links.sh apps/docs/content/docs/cc/turtles/*.mdx
.claude/skills/write-docs/scripts/screenshot.sh /docs/cc/turtles/pose "$SCRATCH/pose.png"
.claude/skills/write-docs/scripts/screenshot.sh /docs/cc/turtles/pose "$SCRATCH/pose-phone.png" 500 1600
```

The screenshot script needs `bun run dev` running in `apps/docs`. 500px is
the narrowest headless Chrome or Edge will lay out, so it stands in for a
phone. Read every
screenshot: tables that overflow a phone, code lines that scroll off, and a
`Cards` grid with one lonely card don't show up any other way.

## Bulk edits

- **Don't reformat whole files.** A formatter or a regex run file-wide also
  rewrites code blocks, table alignment and line endings. Edit what you mean
  to edit, then read `git diff` for every line that isn't the change, and
  revert and hand-fix those files.
- **On Windows, write files as UTF-8.** Scripts that default to the system
  codepage corrupt `×`, `→` and `…`.
- **Code samples contain `import` lines too.** A regex that edits "the imports"
  of an MDX file will also hit the ones in its snippets.

## Sweep for rejected phrasing

Before calling a change done, search all of `apps/docs/content/docs` (not just
the section you touched) for phrasings already rejected:

```sh
grep -rnE "This (page|section|guide) (introduces|covers|explains|will)|[Ii]n this (page|section)|rest of this page|\bnpm (i|install)\b|\bnpx\b|\bpnpm\b|\byarn\b|Node\.js|[Ss]imply|[Jj]ust run|seamless|powerful" apps/docs/content/docs --include=*.mdx
```

Fix each hit in pages you own. List the rest for the user rather than editing
unrelated pages unasked. When the user rejects a new phrasing, add it to this
pattern.
