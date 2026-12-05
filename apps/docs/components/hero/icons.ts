const icon = (rows: ReadonlyArray<string>, palette: Partial<Record<string, string>>) => {
  let rects = "";

  rows.forEach((row, y) => {
    row.split("").forEach((ch, x) => {
      const fill = palette[ch];

      if (fill !== undefined) {
        rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`;
      }
    });
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" shape-rendering="crispEdges">${rects}</svg>`;

  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

/** Hotbar icons: 12×12 pixel maps as CSS `url()` values. */
export const icons = {
  prompt: icon(
    [
      "............",
      ".gggggggggg.",
      ".gbbbbbbbbg.",
      ".gblbbbbbbg.",
      ".gbblbbbbbg.",
      ".gbbblbbbbg.",
      ".gbblbbbbbg.",
      ".gblbbllllg.",
      ".gbbbbbbbbg.",
      ".gggggggggg.",
      "............",
      "............",
    ],
    { g: "#b8bcc4", b: "#1b1d22", l: "#f0f0f0" },
  ),
  reload: icon(
    [
      "............",
      "....aaaa.a..",
      "...a....aa..",
      "..a....aaa..",
      "..a.........",
      ".a..........",
      ".a..........",
      "..a.......a.",
      "..a......a..",
      "...a....a...",
      "....aaaa....",
      "............",
    ],
    { a: "#7fcc19" },
  ),
  monitor: icon(
    [
      "............",
      ".gggggggggg.",
      ".gbbbbbbbbg.",
      ".gbllllbbbg.",
      ".gbbbbbbbbg.",
      ".gblllllbbg.",
      ".gbbbbbbbbg.",
      ".gbllbbbbbg.",
      ".gggggggggg.",
      "....gggg....",
      "...gggggg...",
      "............",
    ],
    { g: "#c9a654", b: "#1b1d22", l: "#7fcc19" },
  ),
  chest: icon(
    [
      "............",
      ".bbbbbbbbbb.",
      ".bwwwwwwwwb.",
      ".bwwwwwwwwb.",
      ".bbbbyybbbb.",
      ".bwwwyywwwb.",
      ".bwwwwwwwwb.",
      ".bwwwwwwwwb.",
      ".bwwwwwwwwb.",
      ".bbbbbbbbbb.",
      "............",
      "............",
    ],
    { b: "#5a4630", w: "#9c7a4c", y: "#dede6c" },
  ),
  bridge: icon(
    [
      "............",
      ".kkkkkkkkkk.",
      ".kcccdddddk.",
      ".kcscpppddk.",
      ".kcccddpddk.",
      ".kdddddpddk.",
      ".kdddddpddk.",
      ".kdddddccck.",
      ".kdddddcsck.",
      ".kdddddccck.",
      ".kkkkkkkkkk.",
      "............",
    ],
    { k: "#1c1f27", d: "#3f4655", c: "#5ee6e0", s: "#0c0d11", p: "#9a6ff0" },
  ),
  antenna: icon(
    [
      "............",
      ".c........c.",
      "c..c....c..c",
      "c.c..ww..c.c",
      "c.c..ww..c.c",
      "c..c.ww.c..c",
      ".c...ww...c.",
      ".....ww.....",
      ".....ww.....",
      "....wwww....",
      "...wwwwww...",
      "............",
    ],
    { c: "#99b2f2", w: "#b8bcc4" },
  ),
} as const;
