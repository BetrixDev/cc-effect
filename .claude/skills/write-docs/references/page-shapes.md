# Page shapes

Each section has the same kinds of page. Their shapes are fixed, so a reader
who knows the turtle docs can find their way around the AP docs.

## Package hub

`<section>/index.mdx` for a package (`cc/turtles/`, `advanced-peripherals/`). The
hub answers: what is this thing in the game, what does the package make of it,
and what do I need to know before any one page? Exemplars: `cc/turtles/index.mdx`,
`advanced-peripherals/index.mdx`.

1. **One paragraph on the game thing, then the package.** What the turtle, the
   mod or the block family does in Minecraft, technically, then in one sentence
   how the package presents it: "Every action is an `Effect`; finding nothing
   is a value and being unable to act is a typed error, named for its cause."
   Never open on the package name.
2. **One whole program** that a reader could put in `src/main.ts` and see do
   something in the world.
3. **What it needs**, right after: the layer and how it fails on the wrong
   computer (`Turtle.layer` fails with `NotATurtle`), the mod version it
   targets.
4. **`## Installing`**: `bun add @cc-effect/<pkg>`, and what it depends on.
5. **The shared ideas, one `##` each**: whatever every page of the section
   relies on (directions and slots; errors; filters; stacks; events; fibers).
   Each answers once, here, so the pages under it don't repeat it.
6. **A map of the pages** when there are more than a handful: a kind → block →
   page table, as on the AP hub. Otherwise link pages where the hub mentions
   them.

## Peripheral or concept page

One page per block or concept (`chat-box`, `player-detector`, `pose`,
`modem`). Exemplars: `advanced-peripherals/chat-box.mdx`, `cc/turtles/pose.mdx`.

1. **One sentence on what it is in the game**, before any code: "A Chat Box
   sends messages to players' chat, shows them toasts, and hears everything said
   in chat."
2. **One whole program** using its main capability.
3. **One `##` per capability**, in the order a reader reaches for them: get it,
   do the main thing, its options, what it reports, its events. Each with its
   snippet.
4. **Limits and gotchas the reader will actually hit**, last: cooldowns, range,
   events that arrive twice with two blocks attached, version differences.
5. Link the shared page instead of repeating it (`Peripheral.find`,
   `PeripheralFailure`, `ApError`, filters).

Cover choices neutrally. Wired and wireless modems, ME and RS bridges, `goTo`
with and without `dig`: say what each is for.

## Tutorial

`cc/getting-started/` pages. Exemplar: `cc/getting-started/index.mdx`.

1. One paragraph on what the reader will have at the end.
2. `## What you need`: Bun, Minecraft with CC: Tweaked, the computer kind.
3. One heading per step. Each shows the command, then what the terminal or the
   computer shows. One new thing per step.
4. `## Next` with `<Cards>`.

## Program pages (player docs)

`programs/<program>/`. Exemplar: `programs/storage-brain/`. The reader is a
player who installs a program with one command and never reads code. **Cut
first.**

- **`index.mdx`**: one or two lines and an example of what it does (a chat
  command, a screenshot), `## Setup` (the blocks, bolded, as a list; the
  `wget run` command; what happens next), the first thing to do after install
  (claiming it), a status or command table if there is one, and `## Updating`.
- **`commands.mdx`**: every command, grouped, each as a code block with a line
  saying what it does.
- **`troubleshooting.mdx`**: bold symptom, then the fix, one paragraph each.
  Uninstalling goes last.
- **Other pages only for a thing players do** (owner and admins), never for
  how the program works or what's on its screen.
- **Screenshots from the game**, taken by the user, in
  `apps/docs/public/images/<program>/`. Ask for them; never mock one up.
- No TypeScript on a player page. No internals, edge cases or tour of the UI.

## Section index for Programs

`programs/index.mdx` is a `<Cards>` list, one card per program, with a one-line
description of what it does for the player.
