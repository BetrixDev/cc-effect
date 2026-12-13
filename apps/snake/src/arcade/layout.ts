/** Width of the side panel that holds the score and the D-pad. */
export const panelWidth = 19;

/** The board, in cells, that fits a `width` by `height` screen beside the panel (cells are 2 wide). */
export const boardSize = (width: number, height: number) => ({
  width: Math.max(6, Math.floor((width - panelWidth - 2) / 2)),
  height: Math.max(5, height - 2),
});
