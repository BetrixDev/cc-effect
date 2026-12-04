import ts from "typescript";

const MAYBE_FALSY =
  ts.TypeFlags.Any |
  ts.TypeFlags.Unknown |
  ts.TypeFlags.TypeParameter |
  ts.TypeFlags.Number |
  ts.TypeFlags.String |
  ts.TypeFlags.BigInt |
  ts.TypeFlags.Enum |
  ts.TypeFlags.Intersection;

export const isThisParameter = (p: ts.ParameterDeclaration) =>
  ts.isIdentifier(p.name) && p.name.text === "this";

const typeAt = (checker: ts.TypeChecker, node: ts.Node) => {
  if (node.pos < 0) {
    return undefined;
  }

  try {
    return checker.getTypeAtLocation(node);
  } catch {
    return undefined;
  }
};

const containsNode = (root: ts.Node, stopAt: (n: ts.Node) => boolean, match: (n: ts.Node) => boolean) => {
  let found = false;

  const scan: (n: ts.Node) => void = (n) => {
    if (found || stopAt(n)) {
      return;
    }

    if (match(n)) {
      found = true;

      return;
    }

    ts.forEachChild(n, scan);
  };

  ts.forEachChild(root, scan);

  return found;
};

const isOwnFunctionScope = (n: ts.Node) =>
  ts.isFunctionDeclaration(n) ||
  ts.isFunctionExpression(n) ||
  ts.isMethodDeclaration(n) ||
  ts.isAccessor(n) ||
  ts.isConstructorDeclaration(n);

export const usesArguments = (fn: ts.Node) =>
  containsNode(fn, isOwnFunctionScope, (n) => ts.isIdentifier(n) && n.text === "arguments");

const usesThis = (body: ts.Node) =>
  containsNode(
    body,
    (n) => ts.isFunctionLike(n) && !ts.isArrowFunction(n),
    (n) => n.kind === ts.SyntaxKind.ThisKeyword,
  );

export const hasYield = (n: ts.Node) =>
  ts.isYieldExpression(n) || containsNode(n, ts.isFunctionLike, ts.isYieldExpression);

export const isCondition = (n: ts.Node) => {
  const p = n.parent as ts.Node | undefined;

  if (p === undefined) {
    return false;
  }

  if (ts.isIfStatement(p) || ts.isWhileStatement(p) || ts.isDoStatement(p)) {
    return p.expression === n;
  }

  if (ts.isForStatement(p) || ts.isConditionalExpression(p)) {
    return p.condition === n;
  }

  return ts.isPrefixUnaryExpression(p) && p.operator === ts.SyntaxKind.ExclamationToken;
};

export const constructorTargets = (sf: ts.SourceFile) => {
  const targets = new Set<string>();
  const called = new Set<string>();
  const candidates: Array<string> = [];

  const scan: (n: ts.Node) => void = (n) => {
    if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(n.left) &&
      n.left.name.text === "prototype" &&
      ts.isIdentifier(n.left.expression)
    ) {
      targets.add(n.left.expression.text);
    }

    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      called.add(n.expression.text);
    }

    if (
      ts.isFunctionDeclaration(n) &&
      n.name !== undefined &&
      n.body !== undefined &&
      (n.body.statements.length === 0 || usesThis(n.body))
    ) {
      candidates.push(n.name.text);
    }

    ts.forEachChild(n, scan);
  };

  scan(sf);

  for (const name of candidates) {
    if (!called.has(name)) {
      targets.add(name);
    }
  }

  return targets;
};

/** Type questions the transformer asks about expressions, answered by the program's checker. */
export const typeQueries = (checker: ts.TypeChecker) => {
  const jsOnlyFalsy = (expr: ts.Node) => {
    const type = typeAt(checker, expr);

    if (type === undefined) {
      return false;
    }

    const parts = type.isUnion() ? type.types : [type];

    return parts.some((t) => {
      if ((t.flags & MAYBE_FALSY) !== 0) {
        return true;
      }

      if (t.isNumberLiteral()) {
        return t.value === 0;
      }

      return t.isStringLiteral() && t.value === "";
    });
  };

  const isStringTyped = (expr: ts.Node) => {
    const type = typeAt(checker, expr);

    if (type === undefined) {
      return false;
    }

    const parts = type.isUnion() ? type.types : [type];

    return parts.every((t) => (t.flags & ts.TypeFlags.StringLike) !== 0);
  };

  const isUntypedCallable = (expr: ts.Node) => {
    const type = typeAt(checker, expr);

    if (type === undefined) {
      return false;
    }

    return (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0 || type.symbol?.name === "Function";
  };

  const isPlainFunction = (expr: ts.Node) => {
    const type = typeAt(checker, expr);

    if (type === undefined || (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) {
      return false;
    }

    const callable = type.getCallSignatures().length > 0 || type.symbol?.name === "Function";

    return callable && type.getConstructSignatures().length === 0;
  };

  const isAnyTyped = (expr: ts.Node) => {
    const type = typeAt(checker, expr);

    return type !== undefined && (type.flags & ts.TypeFlags.Any) !== 0;
  };

  return { jsOnlyFalsy, isStringTyped, isUntypedCallable, isPlainFunction, isAnyTyped };
};
