import ts from "typescript";
import {
  constructorTargets,
  hasYield,
  isCondition,
  isThisParameter,
  typeQueries,
  usesArguments,
} from "./analysis.ts";

const SHIM_STATIC = new Map<string, ReadonlySet<string>>([
  [
    "Object",
    new Set([
      "create",
      "hasOwn",
      "is",
      "freeze",
      "getPrototypeOf",
      "setPrototypeOf",
      "defineProperties",
      "isExtensible",
      "getOwnPropertySymbols",
      "getOwnPropertyNames",
    ]),
  ],
  ["Math", new Set(["imul", "clz32"])],
  ["Number", new Set(["isSafeInteger"])],
  ["String", new Set(["fromCodePoint"])],
]);

const STRING_METHODS = new Set([
  "match",
  "matchAll",
  "search",
  "lastIndexOf",
  "codePointAt",
  "at",
  "normalize",
  "localeCompare",
  "toLocaleUpperCase",
  "toLocaleLowerCase",
]);

const DYNAMIC_CALLS = new Set(["call", "apply", "bind"]);

const ARRAY_PROTOTYPE_CALLS = new Set(["slice"]);

/** How many times each rewrite fired, for build reports. */
export type TransformStats = Record<string, number>;

const isAccessor = (p: ts.ObjectLiteralElementLike) => ts.isGetAccessor(p) || ts.isSetAccessor(p);

type FunctionWithBody = ts.FunctionExpression | ts.FunctionDeclaration | ts.MethodDeclaration;

/**
 * A TypeScript transformer, run inside TSTL, that rewrites JavaScript features TSTL can't lower (or
 * lowers wrongly) into forms it handles, or into calls to the Lua shims in `lua/` (the `__P` table).
 * The rewrites are listed in `docs/toolchain.md`.
 */
export const makeTransformer = (program: ts.Program, stats: TransformStats = {}) => {
  const checker = program.getTypeChecker();

  const count = (rule: string) => {
    stats[rule] = (stats[rule] ?? 0) + 1;
  };

  const { jsOnlyFalsy, isStringTyped, isUntypedCallable, isPlainFunction } = typeQueries(checker);

  return (ctx: ts.TransformationContext) => (sf: ts.SourceFile) => {
    const f = ctx.factory;
    const ctorTargets = constructorTargets(sf);
    const shim = (name: string) => f.createPropertyAccessExpression(f.createIdentifier("__P"), name);

    const callShim = (name: string, args: ReadonlyArray<ts.Expression>) =>
      f.createCallExpression(shim(name), undefined, args);

    const thunk = (e: ts.Expression) =>
      f.createArrowFunction(undefined, undefined, [], undefined, undefined, e);

    const visitExpression: (node: ts.Expression) => ts.Expression = (node) =>
      ts.visitNode(node, visit, ts.isExpression);

    const visitArgs = (args: ts.NodeArray<ts.Expression>) => args.map(visitExpression);

    const visit: (node: ts.Node) => ts.Node = (node) => {
      if (
        ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
          node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) &&
        jsOnlyFalsy(node.left) &&
        !hasYield(node.right)
      ) {
        count("logical");

        const helper = node.operatorToken.kind === ts.SyntaxKind.BarBarToken ? "orElse" : "andThen";
        const rewritten = callShim(helper, [visitExpression(node.left), thunk(visitExpression(node.right))]);

        return truthyIfCondition(node, rewritten);
      }

      const rewritten = rewrite(node);

      return ts.isExpression(node) && ts.isExpression(rewritten)
        ? truthyIfCondition(node, rewritten)
        : rewritten;
    };

    const truthyIfCondition = (original: ts.Expression, expr: ts.Expression) => {
      if (!isCondition(original) || !jsOnlyFalsy(original)) {
        return expr;
      }

      count("truthy");

      return callShim("truthy", [expr]);
    };

    const toConstructor = (fn: ts.FunctionDeclaration | ts.FunctionExpression) =>
      f.createConstructorDeclaration(
        undefined,
        fn.parameters.filter((p) => !isThisParameter(p)).map((p) => ts.visitNode(p, visit, ts.isParameter)),
        fn.body === undefined ? undefined : ts.visitNode(fn.body, visit, ts.isBlock),
      );

    const withRestArguments = (node: FunctionWithBody, body: ts.Block) => {
      const params = node.parameters.filter((p) => !isThisParameter(p));

      const rest = f.createParameterDeclaration(
        undefined,
        f.createToken(ts.SyntaxKind.DotDotDotToken),
        "__arguments",
      );

      const destructure =
        params.length === 0
          ? []
          : [
              f.createVariableStatement(
                undefined,
                f.createVariableDeclarationList(
                  [
                    f.createVariableDeclaration(
                      f.createArrayBindingPattern(
                        params.map((p) => f.createBindingElement(undefined, undefined, p.name)),
                      ),
                      undefined,
                      undefined,
                      f.createIdentifier("__arguments"),
                    ),
                  ],
                  ts.NodeFlags.Let,
                ),
              ),
            ];

      const visited = ts.visitEachChild(body, visit, ctx);
      const newBody = f.updateBlock(visited, [...destructure, ...visited.statements]);
      const newParams = [...node.parameters.filter(isThisParameter), rest];

      if (ts.isMethodDeclaration(node)) {
        return f.updateMethodDeclaration(
          node,
          node.modifiers,
          node.asteriskToken,
          ts.visitNode(node.name, visit, ts.isPropertyName),
          node.questionToken,
          node.typeParameters,
          newParams,
          node.type,
          newBody,
        );
      }

      if (ts.isFunctionExpression(node)) {
        return f.updateFunctionExpression(
          node,
          node.modifiers,
          node.asteriskToken,
          node.name,
          node.typeParameters,
          newParams,
          node.type,
          newBody,
        );
      }

      return f.updateFunctionDeclaration(
        node,
        node.modifiers,
        node.asteriskToken,
        node.name,
        node.typeParameters,
        newParams,
        node.type,
        newBody,
      );
    };

    const accessorsToDefineProperty = (node: ts.ObjectLiteralExpression) => {
      let expr: ts.Expression = f.createObjectLiteralExpression(
        node.properties
          .filter((p) => !isAccessor(p))
          .map((p) => ts.visitNode(p, visit, ts.isObjectLiteralElementLike)),
        true,
      );

      for (const accessor of node.properties.filter((p) => ts.isGetAccessor(p) || ts.isSetAccessor(p))) {
        const key = ts.isIdentifier(accessor.name)
          ? f.createStringLiteral(accessor.name.text)
          : ts.isComputedPropertyName(accessor.name)
            ? visitExpression(accessor.name.expression)
            : accessor.name;

        const fn = f.createFunctionExpression(
          undefined,
          undefined,
          undefined,
          undefined,
          [
            f.createParameterDeclaration(
              undefined,
              undefined,
              "this",
              undefined,
              f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword),
            ),
            ...accessor.parameters,
          ],
          undefined,
          accessor.body === undefined ? f.createBlock([]) : ts.visitNode(accessor.body, visit, ts.isBlock),
        );

        expr = callShim("defineProperty", [
          expr,
          key,
          f.createObjectLiteralExpression([
            f.createPropertyAssignment(ts.isGetAccessor(accessor) ? "get" : "set", fn),
            f.createPropertyAssignment("enumerable", f.createTrue()),
            f.createPropertyAssignment("configurable", f.createTrue()),
          ]),
        ]);
      }

      return expr;
    };

    const rewriteCall: (node: ts.CallExpression) => ts.Node | undefined = (node) => {
      const callee = node.expression;

      if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "call" &&
        ts.isPropertyAccessExpression(callee.expression) &&
        ARRAY_PROTOTYPE_CALLS.has(callee.expression.name.text) &&
        ts.isPropertyAccessExpression(callee.expression.expression) &&
        callee.expression.expression.name.text === "prototype" &&
        ts.isIdentifier(callee.expression.expression.expression) &&
        callee.expression.expression.expression.text === "Array"
      ) {
        count("arrayProtoCall");

        return callShim(`Array_${callee.expression.name.text}`, visitArgs(node.arguments));
      }

      if (ts.isPropertyAccessExpression(callee)) {
        const name = callee.name.text;

        if (STRING_METHODS.has(name) && isStringTyped(callee.expression)) {
          count("strMethods");

          return callShim(`str_${name}`, [visitExpression(callee.expression), ...visitArgs(node.arguments)]);
        }

        if (DYNAMIC_CALLS.has(name) && isUntypedCallable(callee.expression)) {
          count("dynCall");

          return callShim(`fn_${name}`, [visitExpression(callee.expression), ...visitArgs(node.arguments)]);
        }

        if (
          ts.isIdentifier(callee.expression) &&
          (SHIM_STATIC.get(callee.expression.text)?.has(name) ?? false)
        ) {
          count("staticShim");

          return callShim(`${callee.expression.text}_${name}`, visitArgs(node.arguments));
        }
      }

      if (
        node.arguments.length === 0 &&
        ts.isElementAccessExpression(callee) &&
        ts.isPropertyAccessExpression(callee.argumentExpression) &&
        callee.argumentExpression.name.text === "iterator" &&
        ts.isIdentifier(callee.argumentExpression.expression) &&
        callee.argumentExpression.expression.text === "Symbol"
      ) {
        count("iter");

        return callShim("getIterator", [visitExpression(callee.expression)]);
      }

      return undefined;
    };

    const rewrite: (node: ts.Node) => ts.Node = (node) => {
      if (ts.isClassExpression(node) && node.name === undefined) {
        count("anonClasses");

        return ts.visitEachChild(
          f.updateClassExpression(
            node,
            node.modifiers,
            f.createIdentifier("____AnonClass"),
            node.typeParameters,
            node.heritageClauses,
            node.members,
          ),
          visit,
          ctx,
        );
      }

      if (ts.isCallExpression(node)) {
        const call = rewriteCall(node);

        if (call !== undefined) {
          return call;
        }
      }

      if (
        ts.isElementAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "arguments"
      ) {
        return callShim("argAt", [
          f.createIdentifier("__arguments"),
          visitExpression(node.argumentExpression),
        ]);
      }

      if (
        ts.isPropertyAccessExpression(node) &&
        (node.name.text === "length" || node.name.text === "name") &&
        !(
          ts.isBinaryExpression(node.parent) &&
          node.parent.left === node &&
          node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
        ) &&
        isPlainFunction(node.expression)
      ) {
        count("fnProp");

        return callShim("fnProp", [visitExpression(node.expression), f.createStringLiteral(node.name.text)]);
      }

      if (
        ts.isFunctionDeclaration(node) &&
        node.name !== undefined &&
        ctorTargets.has(node.name.text) &&
        node.body !== undefined
      ) {
        count("ctorFns");

        const modifiers = ts.getModifiers(node)?.filter((m) => m.kind === ts.SyntaxKind.ExportKeyword);

        return f.createClassDeclaration(modifiers, node.name, undefined, undefined, [toConstructor(node)]);
      }

      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        ctorTargets.has(node.name.text) &&
        node.initializer !== undefined
      ) {
        let init = node.initializer;

        while (ts.isAsExpression(init) || ts.isParenthesizedExpression(init)) {
          init = init.expression;
        }

        if (ts.isFunctionExpression(init)) {
          count("ctorFns");

          return f.updateVariableDeclaration(
            node,
            node.name,
            undefined,
            undefined,
            f.createClassExpression(undefined, f.createIdentifier(node.name.text), undefined, undefined, [
              toConstructor(init),
            ]),
          );
        }
      }

      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left) &&
        node.left.name.text === "prototype" &&
        ts.isIdentifier(node.left.expression) &&
        ctorTargets.has(node.left.expression.text)
      ) {
        return callShim("setClassProto", [node.left.expression, visitExpression(node.right)]);
      }

      if (ts.isPrivateIdentifier(node)) {
        count("privateNames");

        return f.createIdentifier(`__priv_${node.text.slice(1)}`);
      }

      if (
        ts.isIdentifier(node) &&
        node.text === "arguments" &&
        !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
      ) {
        return f.createIdentifier("__arguments");
      }

      if (
        (ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) &&
        node.body !== undefined &&
        usesArguments(node)
      ) {
        count("arguments");

        return withRestArguments(node, node.body);
      }

      if (ts.isRegularExpressionLiteral(node)) {
        count("regex");

        const end = node.text.lastIndexOf("/");

        return callShim("RegExp", [
          f.createStringLiteral(node.text.slice(1, end)),
          f.createStringLiteral(node.text.slice(end + 1)),
        ]);
      }

      if (
        ts.isNewExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "Array" &&
        node.arguments?.length === 1 &&
        node.arguments[0] !== undefined
      ) {
        return callShim("newArray", [visitExpression(node.arguments[0])]);
      }

      if (
        ts.isObjectLiteralExpression(node) &&
        node.properties.some((p) => ts.isGetAccessor(p) || ts.isSetAccessor(p))
      ) {
        count("accessors");

        return accessorsToDefineProperty(node);
      }

      return ts.visitEachChild(node, visit, ctx);
    };

    return ts.visitNode(sf, visit, ts.isSourceFile);
  };
};
