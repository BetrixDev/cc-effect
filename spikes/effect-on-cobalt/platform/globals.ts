// The CC: Tweaked globals the platform layer uses. In the package these come from
// @jackmacwindows/cc-types; the spike declares the few it needs. CC objects take no self: `this: void`.

/** A terminal-like object: `term` itself, a `window`, or a wrapped monitor. */
export interface Redirect {
  write(this: void, text: string): void
  blit(this: void, text: string, textColours: string, backgroundColours: string): void
  clear(this: void): void
  clearLine(this: void): void
  getCursorPos(this: void): LuaMultiReturn<[number, number]>
  setCursorPos(this: void, x: number, y: number): void
  getSize(this: void): LuaMultiReturn<[number, number]>
  scroll(this: void, lines: number): void
  getTextColour(this: void): number
  setTextColour(this: void, colour: number): void
  getBackgroundColour(this: void): number
  setBackgroundColour(this: void, colour: number): void
  isColour(this: void): boolean
}

export interface Monitor extends Redirect {
  setTextScale(this: void, scale: number): void
}

declare global {
  const term: Redirect & { current(this: void): Redirect }
  const colours: Readonly<Record<
    | "white" | "orange" | "magenta" | "lightBlue" | "yellow" | "lime" | "pink" | "grey"
    | "lightGrey" | "cyan" | "purple" | "blue" | "brown" | "green" | "red" | "black",
    number
  >>
  const peripheral: {
    find(this: void, type: string): unknown
    getNames(this: void): Array<string>
    getType(this: void, name: string): string | undefined
    wrap(this: void, name: string): unknown
  }
}
