import type { Plugin } from "typescript-to-lua";

// WARNING: TSTL's `yield*` helper drops resumed values for non-generator iterables, breaking Effect.gen; see docs/tstl-findings.md.

const HELPER = "function __TS__DelegatedYield";

const BROKEN =
  /local iterator = iterable\[Symbol\.iterator\]\(iterable\)(\s+)while true do(\s+)local result = iterator:next\(\)([\s\S]*?)coroutine\.yield\(result\.value\)/u;

const FIXED =
  "local iterator = iterable[Symbol.iterator](iterable)$1local received$1while true do$2local result = iterator:next(received)$3received = coroutine.yield(result.value)";

/**
 * Patches `__TS__DelegatedYield` in emitted Lua so `yield*` forwards resumed values. Returns the
 * code unchanged when the helper is absent or already patched; throws on an unknown shape.
 *
 * Only the helper's own body (up to its `end` at the same indentation) is searched: other lualib
 * helpers (WeakMap, Map, Set, Promise.all, …) contain the same iterator loop and may be emitted first.
 */
export const patchDelegatedYield = (code: string, fileName = "<lualib>") => {
  const start = code.indexOf(HELPER);

  if (start === -1) {
    return code;
  }

  const lineStart = code.lastIndexOf("\n", start) + 1;
  const indent = /^[ \t]*/u.exec(code.slice(lineStart, start))?.[0] ?? "";
  const endMatch = new RegExp(String.raw`\n${indent}end(?=\r?\n|$)`, "u").exec(code.slice(start));
  const end = endMatch === null ? code.length : start + endMatch.index + endMatch[0].length;
  const helper = code.slice(start, end);

  if (BROKEN.test(helper)) {
    return code.slice(0, start) + helper.replace(BROKEN, FIXED) + code.slice(end);
  }

  if (helper.includes("iterator:next(received)")) {
    return code;
  }

  throw new Error(
    `@cc-effect/tstl-plugin: __TS__DelegatedYield in ${fileName} has an unexpected shape; update the patch.`,
  );
};

const plugin: Plugin = {
  beforeEmit(_program, _options, _emitHost, result) {
    for (const file of result) {
      file.code = patchDelegatedYield(file.code, file.outputPath);
    }
  },
};

export default plugin;
