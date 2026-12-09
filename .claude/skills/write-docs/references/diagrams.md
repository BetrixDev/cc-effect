# Diagrams

The site has no diagram components yet. Pages lean on whole programs, small
mapping tables and in-game screenshots, and that's fine: most pages don't need
a drawing. Before adding the first diagram, propose it to the user with the
question it answers, build one component in `apps/docs/components/diagrams/`,
register it in `components/mdx.tsx`, try it on its best page, and show the user
before using it anywhere else.

These rules come from Alchemy's docs, where diagrams were reviewed harder than
anything else. Every one replaced a diagram that was rejected there.

## When a page needs one

- **Draw what a reader would get wrong.** Ask what the section is about and
  what the reader will misunderstand, then draw that. Good candidates here:
  how computers, modems and the relay connect during `cc-effect dev`; where a
  turtle's `Pose` thinks it is against where it is; a channel's messages
  reaching every modem in range; an ME network with a bridge and the computer
  beside it.
- **Skip it** for pages about a way of writing code, for tutorials, and for
  player pages (they get screenshots).
- **Never a table of text in boxes.** A grid of sentences shows nothing a
  paragraph doesn't.
- **Never a request bouncing between boxes** unless the order of the messages
  is itself the idea (a ModemRpc call and its reply might be).

## How to draw it

- **Containment is a border, never an arrow.** A computer around its program,
  a network around its storage. Arrows only for things that move or call.
- **Connections are arrows with a short verb** (`transmits`, `wraps`,
  `exports to`), not text inside a box.
- **Every box connects to the story, or goes.**
- **A box holds only what really runs or lives in it.** Check the source.
- **A property is not a box.** A modem's channel or a turtle's fuel goes
  inside its box.
- **Use the page's own names and values**: `channel 7`, `monitor_2`,
  `computer #4`, `minecraft:iron_ingot`.
- **The same thing gets the same icon on every page.**
- **It reads at the column's width and on a phone.** Lay wide things out top
  to bottom, keep labels short (about 16 characters), and look at it on the
  dev server at both widths before showing anyone.
- **The caption says what the picture means**, in a sentence or two, under
  the drawing.
