const newLine = (redirect: ITerminal) => {
  const [, y] = redirect.getCursorPos();
  const [, height] = redirect.getSize();

  if (y >= height) {
    redirect.scroll(1);

    redirect.setCursorPos(1, height);
  } else {
    redirect.setCursorPos(1, y + 1);
  }
};

/** Writes text, wrapping at the right edge, then moves to the next line (scrolling at the bottom). */
export const printUnsafe = (redirect: ITerminal, text: string) => {
  const [width] = redirect.getSize();

  for (const line of text.split("\n")) {
    let rest = line;

    for (;;) {
      const [x] = redirect.getCursorPos();
      const room = Math.max(1, width - x + 1);

      redirect.write(rest.slice(0, room));

      rest = rest.slice(room);

      if (rest.length === 0) {
        break;
      }

      newLine(redirect);
    }

    newLine(redirect);
  }
};
