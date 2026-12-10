# Voice

Docs speak to someone doing a task: what to do and what they'll see. Write one
or two short lines, then a snippet, all the way down. Let the code speak.

## Sentences

- **Second person, present tense.** "Attach a wired modem to the bridge." Not
  "Users may wish to…", and not "we".
- **Instructions and observations, not internals.** Say what the reader writes
  and what happens in the world. Don't narrate how the wrapper decodes a Lua
  table or which coroutine resumes. Keep an internal only when it changes what
  the reader does: "a tag reads each slot's details, which takes a game tick per
  occupied slot; ids and predicates don't."
- **Never talk about the page itself.** No "This page introduces…", "Below
  we…", "The rest of this page explains…". Say the thing. Don't explain why a
  limitation exists unless the reason tells the reader what to do.
- **Plain words.** create, not provision. attach, not mount (unless it's CC's
  own word). stop, not terminate. while it runs, not at runtime. Use CC's and
  the mod's own names for things: computer, turtle, pocket computer, wired
  modem, Advanced Monitor, ME Bridge.
- **State the thing plainly.** "A modem sends messages to other computers on
  numbered channels." No "powerful", "seamless", "simply", "just".
- **Capitalize blocks and items as the game does**: Chat Box, Player Detector,
  Advanced Computer. Code names stay in backticks: `ChatBox`, `Turtle`.

## Shape

- **Prose, not bullets.** An explanatory bullet list becomes prose, or small
  headings each with its own snippet. Lists are fine for list-shaped things:
  prerequisites, the blocks a setup needs, an ordered fallback.
- **Tables only to map things**: an action to what it gives and how it fails,
  an option to its default and meaning, a status to what it means, a kind to
  its block and page. Never use a table as the explanation.
- **Budget prose at a third of a first draft.** Cut reference minutiae: the
  types in the editor list every field.
- **Build ideas progressively.** Before writing, list the reader's questions in
  order and answer each with prose plus the smallest snippet.
- **Bold a term once, where it's defined.** On player pages, bold the blocks a
  setup needs.
- **Callouts sparingly.** `<Callout type="warn">` only for something that costs
  the reader (a session command that works like a password). Never for a plain
  fact.
- **End with where to go next** when there's a deeper page: "See [Pose and
  navigation](/docs/cc/turtles/pose)." A tutorial ends with `<Cards>`.

## Snippets

- **Whole programs when a snippet has imports**: imports, `const program =
  Effect.gen(function* () { … })`, then `CcRuntime.runMain(program)`. No `...`
  elisions, no placeholders. `yield*` fragments without imports are fine when
  they're clearly inside an `Effect.gen` and follow a whole program on the
  same page.
- **Import the way the packages document**: `import * as Effect from
  "effect/Effect"`, named imports from `@cc-effect/*`.
- **One `runMain`, one layer.** Merge layers once (`Layer.mergeAll(...)`) and
  pass them as `{ layer }`. Never chain `Effect.provide`.
- **Lead with the call, not a variable.** `yield* chat.say("hi")`, not `const
  r = yield* chat.say("hi")` when `r` is never used.
- **Comments say what a line gives back**, briefly, at the end of the line:
  `const logs = yield* turtle.find("#minecraft:logs"); // Option<Stack>`.
- **Terminal and in-game text in a bare fenced block** (no language): what
  `bun run dev` prints, a `wget run …` command typed on a computer, a chat
  command like `!item set stone goal 5k`. Shell commands on the reader's
  machine are ```sh.
- **Show real output** you have seen, trimmed, not invented. A session id or
  a hash can be shortened with `…`.
- **Tutorials**: one new thing per snippet, one heading per step.
