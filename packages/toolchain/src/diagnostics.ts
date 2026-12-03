import ts from "typescript";

const IGNORED = new Set([5096]);

/** A compiler message, as `file(line,col): message`. */
export interface Diagnostic {
  readonly category: "error" | "warning";
  readonly text: string;
}

/** The program or a library did not compile; `diagnostics` says why. */
export class CompileFailed extends Error {
  readonly diagnostics: ReadonlyArray<Diagnostic>;

  constructor(diagnostics: ReadonlyArray<Diagnostic>) {
    super(`Compilation failed:\n${diagnostics.map((d) => d.text).join("\n")}`);

    this.name = "CompileFailed";
    this.diagnostics = diagnostics;
  }
}

/** False for diagnostics the toolchain's own settings cause (`allowImportingTsExtensions` with emit). */
export const isReported = (d: ts.Diagnostic) => !IGNORED.has(d.code);

/** A TypeScript or TSTL diagnostic as text with its location. */
export const toDiagnostic = (d: ts.Diagnostic) => {
  const message = ts.flattenDiagnosticMessageText(d.messageText, "\n");

  const location =
    d.file === undefined || d.start === undefined ? undefined : d.file.getLineAndCharacterOfPosition(d.start);

  const where =
    d.file === undefined || location === undefined
      ? ""
      : `${d.file.fileName}(${location.line + 1},${location.character + 1}): `;

  const diagnostic: Diagnostic = {
    category: d.category === ts.DiagnosticCategory.Error ? "error" : "warning",
    text: `${where}${message}`,
  };

  return diagnostic;
};
