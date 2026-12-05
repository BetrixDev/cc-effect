const isWordChar = (c: string) => /\w/u.test(c);

const longBracketLevel = (code: string, at: number) => {
  const match = /^\[(=*)\[/u.exec(code.slice(at, at + 64));

  return match === null ? undefined : (match[1] ?? "").length;
};

const longBracketEnd = (code: string, at: number, level: number) => {
  const close = `]${"=".repeat(level)}]`;
  const end = code.indexOf(close, at);

  return end === -1 ? code.length : end + close.length;
};

const quotedStringEnd = (code: string, at: number) => {
  const quote = code[at];
  let i = at + 1;

  while (i < code.length && code[i] !== quote) {
    i += code[i] === "\\" ? 2 : 1;
  }

  return i + 1;
};

const isNumberStart = (code: string, at: number) => /^\.?\d/u.test(code.slice(at, at + 2));

const wordEnd = (code: string, at: number) => {
  const isNumber = isNumberStart(code, at);
  const exponent = /^0x/iu.test(code.slice(at, at + 2)) ? /[pP]/u : /[eE]/u;
  let i = at;

  while (i < code.length) {
    const c = code[i] ?? "";
    const exponentSign = isNumber && (c === "+" || c === "-") && exponent.test(code[i - 1] ?? "");

    if (!(isWordChar(c) || (isNumber && c === ".") || exponentSign)) {
      break;
    }

    i += 1;
  }

  return i;
};

const OPERATORS = ["...", "..", "==", "~=", "<=", ">=", "::", "//", ">>", "<<"];

const operatorEnd = (code: string, at: number) =>
  at + (OPERATORS.find((op) => code.startsWith(op, at))?.length ?? 1);

const MERGING_PAIRS = new Set(["--", "[[", "[=", "==", "<=", ">=", "~=", "//", "::", "<<", ">>", ".."]);

const wouldMerge = (before: string, beforeIsNumber: boolean, after: string) =>
  (isWordChar(before) && isWordChar(after)) ||
  (beforeIsNumber && after === ".") ||
  MERGING_PAIRS.has(before + after);

/**
 * Removes comments and the spaces Lua doesn't need, keeping every line break so line N of the
 * output is line N of the input. Strings, including long-bracket strings, are kept as they are.
 */
export const minifyLua = (code: string) => {
  const out: Array<string> = [];
  let last = "";
  let lastIsNumber = false;
  let separated = false;
  let i = 0;

  const skip = (end: number) => {
    const lines = code.slice(i, end).split("\n").length - 1;

    out.push("\n".repeat(lines));

    separated ||= lines === 0;

    last = lines === 0 ? last : "";

    i = end;
  };

  const token = (end: number, isNumber = false) => {
    const text = code.slice(i, end);

    if (separated && last !== "" && wouldMerge(last, lastIsNumber, text[0] ?? "")) {
      out.push(" ");
    }

    out.push(text);

    last = text.at(-1) ?? "";

    lastIsNumber = isNumber;

    separated = false;

    i = end;
  };

  while (i < code.length) {
    const c = code[i] ?? "";

    if (/\s/u.test(c)) {
      let end = i;

      while (end < code.length && /\s/u.test(code[end] ?? "")) {
        end += 1;
      }

      skip(end);
    } else if (code.startsWith("--", i)) {
      const level = longBracketLevel(code, i + 2);
      const lineEnd = code.indexOf("\n", i);

      skip(
        level === undefined ? (lineEnd === -1 ? code.length : lineEnd) : longBracketEnd(code, i + 2, level),
      );
    } else if (c === '"' || c === "'") {
      token(quotedStringEnd(code, i));
    } else if (c === "[" && longBracketLevel(code, i) !== undefined) {
      token(longBracketEnd(code, i, longBracketLevel(code, i) ?? 0));
    } else if (isWordChar(c) || isNumberStart(code, i)) {
      token(wordEnd(code, i), isNumberStart(code, i));
    } else {
      token(operatorEnd(code, i));
    }
  }

  return out.join("");
};
