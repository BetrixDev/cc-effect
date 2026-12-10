/** Stage width, in px, below which the code panel stacks above the computer. Matches hero.css. */
export const STACK_BELOW = 640;

/** Whether the code panel sits above the computer (portrait or narrow stage) rather than beside it. */
export const isStacked = (width: number, height: number) => width < height || width < STACK_BELOW;
