import type { Plugin } from "typescript-to-lua";

// WARNING: TSTL's `yield*` helper drops resumed values for non-generator iterables, breaking Effect.gen; see docs/tstl-findings.md.

const BROKEN =
  /local iterator = iterable\[Symbol\.iterator\]\(iterable\)(\s+)while true do(\s+)local result = iterator:next\(\)([\s\S]*?)coroutine\.yield\(result\.value\)/u;

const FIXED =
  "local iterator = iterable[Symbol.iterator](iterable)$1local received$1while true do$2local result = iterator:next(received)$3received = coroutine.yield(result.value)";

const plugin: Plugin = {
  beforeEmit(_program, _options, _emitHost, result) {
    for (const file of result) {
      if (!file.code.includes("function __TS__DelegatedYield")) {
        continue;
      }

      if (!BROKEN.test(file.code)) {
        if (file.code.includes("iterator:next(received)")) {
          continue;
        }

        throw new Error(
          `@cc-effect/tstl-plugin: __TS__DelegatedYield in ${file.outputPath} has an unexpected shape; update the patch.`,
        );
      }

      file.code = file.code.replace(BROKEN, FIXED);
    }
  },
};

export default plugin;
