// TS source transformer run inside TSTL: rewrites JS features TSTL can't lower (or lowers wrongly)
// into forms it handles, or into calls to the Lua shims in lua/ (the `__P` table).
const ts = require("typescript");

const SHIM_STATIC = {
  Object: ["create", "hasOwn", "is", "freeze", "getPrototypeOf", "setPrototypeOf", "defineProperties",
    "isExtensible", "getOwnPropertySymbols", "getOwnPropertyNames"],
  Math: ["imul", "clz32"],
  Number: ["isSafeInteger"],
  String: ["fromCodePoint"],
};

const stats = { truthy: 0, logical: 0, ctorFns: 0, anonClasses: 0 };
process.on("exit", () => console.log("[transform] rewrites:", JSON.stringify(stats)));

module.exports = (program) => (ctx) => (sf) => {
  const f = ctx.factory;
  const checker = program.getTypeChecker();
  const F = ts.TypeFlags;
  // Can this expression be 0, "", NaN (falsy in JS, truthy in Lua)? any/unknown/generics: assume yes.
  const jsOnlyFalsy = (expr) => {
    if (!expr || expr.pos < 0 || !expr.parent) return false;
    let t; try { t = checker.getTypeAtLocation(expr); } catch { return false; }
    const types = t.isUnion() ? t.types : [t];
    return types.some((x) => {
      if (x.flags & (F.Any | F.Unknown | F.TypeParameter | F.Number | F.String | F.BigInt | F.Enum | F.Intersection)) return true;
      if (x.flags & F.NumberLiteral) return x.value === 0;
      if (x.flags & F.StringLiteral) return x.value === "";
      return false;
    });
  };
  const isCondition = (n) => {
    const p = n.parent; if (!p) return false;
    return ((ts.isIfStatement(p) || ts.isWhileStatement(p) || ts.isDoStatement(p)) && p.expression === n)
      || ((ts.isForStatement(p) || ts.isConditionalExpression(p)) && p.condition === n)
      || (ts.isPrefixUnaryExpression(p) && p.operator === ts.SyntaxKind.ExclamationToken);
  };
  const hasYield = (n) => { let y = false; const sc = (c) => { if (y || ts.isFunctionLike(c)) return; if (ts.isYieldExpression(c)) y = true; else ts.forEachChild(c, sc); }; sc(n); return y; };
  const thunk = (e) => f.createArrowFunction(undefined, undefined, [], undefined, undefined, e);
  const P = (name) => f.createPropertyAccessExpression(f.createIdentifier("__P"), name);

  const usesArguments = (fn) => {
    let found = false;
    const scan = (n) => {
      if (found) return;
      if (n !== fn && (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isMethodDeclaration(n) || ts.isAccessor(n) || ts.isConstructorDeclaration(n))) return;
      if (ts.isIdentifier(n) && n.text === "arguments") { found = true; return; }
      ts.forEachChild(n, scan);
    };
    ts.forEachChild(fn, scan);
    return found;
  };

  const protoTargets = new Set();
  const scanProto = (n) => {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left)
        && n.left.name.text === "prototype" && ts.isIdentifier(n.left.expression)) protoTargets.add(n.left.expression.text);
    ts.forEachChild(n, scanProto);
  };
  scanProto(sf);
  // Capitalized function declarations never called directly are used as constructors/objects: make them classes too.
  const called = new Set(), fnDecls = [];
  const usesThis = (b) => { let u = false; const sc = (c) => { if (u || (ts.isFunctionLike(c) && !ts.isArrowFunction(c))) return; if (c.kind === ts.SyntaxKind.ThisKeyword) u = true; else ts.forEachChild(c, sc); }; ts.forEachChild(b, sc); return u; };
  const scanCalls = (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) called.add(n.expression.text);
    if (ts.isFunctionDeclaration(n) && n.name && n.body && (n.body.statements.length === 0 || usesThis(n.body))) fnDecls.push(n.name.text);
    ts.forEachChild(n, scanCalls);
  };
  scanCalls(sf);
  for (const name of fnDecls) if (!called.has(name)) protoTargets.add(name);
  const visit = (node) => {
    const orig = node;
    // a || b / a && b with a possibly 0/"": __P.orElse(a, () => b) / __P.andThen(a, () => b)
    if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.BarBarToken || node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
        && jsOnlyFalsy(node.left) && !hasYield(node.right)) {
      stats.logical++;
      const r = f.createCallExpression(P(node.operatorToken.kind === ts.SyntaxKind.BarBarToken ? "orElse" : "andThen"), undefined, [visit(node.left), thunk(visit(node.right))]);
      return isCondition(orig) && jsOnlyFalsy(orig) ? (stats.truthy++, f.createCallExpression(P("truthy"), undefined, [r])) : r;
    }
    const r = visitInner(node);
    if (ts.isExpression(orig) && isCondition(orig) && jsOnlyFalsy(orig)) { stats.truthy++; return f.createCallExpression(P("truthy"), undefined, [r]); }
    return r;
  };
  const visitInner = (node) => {
    // TSTL 1.37 crashes naming anonymous class expressions whose parent is synthesized; name them.
    if (ts.isClassExpression(node) && !node.name) {
      stats.anonClasses++;
      return ts.visitEachChild(f.updateClassExpression(node, node.modifiers, f.createIdentifier("____AnonClass"), node.typeParameters, node.heritageClauses, node.members), visit, ctx);
    }
    // Unsupported string methods on string-typed receivers -> __P.str_<name>(s, ...)
    const STR = ["match", "matchAll", "search", "lastIndexOf", "codePointAt", "at", "normalize", "localeCompare", "toLocaleUpperCase", "toLocaleLowerCase"];
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && STR.includes(node.expression.name.text) && node.pos >= 0) {
      let t; try { t = checker.getTypeAtLocation(node.expression.expression); } catch {}
      if (t && (t.flags & F.StringLike || (t.isUnion() && t.types.every((x) => x.flags & F.StringLike)))) {
        stats.strMethods = (stats.strMethods ?? 0) + 1;
        return f.createCallExpression(P("str_" + node.expression.name.text), undefined, [ts.visitNode(node.expression.expression, visit), ...node.arguments.map((a) => ts.visitNode(a, visit))]);
      }
    }
    // x[Symbol.iterator]() -> __P.getIterator(x): plain Lua arrays have no Symbol.iterator.
    if (ts.isCallExpression(node) && node.arguments.length === 0 && ts.isElementAccessExpression(node.expression)
        && ts.isPropertyAccessExpression(node.expression.argumentExpression) && node.expression.argumentExpression.name.text === "iterator"
        && ts.isIdentifier(node.expression.argumentExpression.expression) && node.expression.argumentExpression.expression.text === "Symbol") {
      stats.iter = (stats.iter ?? 0) + 1;
      return f.createCallExpression(P("getIterator"), undefined, [ts.visitNode(node.expression.expression, visit)]);
    }
    // x.call/apply/bind(...) where x is any/unknown/Function: TSTL can't tell it's a function.
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ["call", "apply", "bind"].includes(node.expression.name.text) && node.pos >= 0) {
      let t; try { t = checker.getTypeAtLocation(node.expression.expression); } catch {}
      if (t && ((t.flags & (F.Any | F.Unknown)) || t.symbol?.name === "Function")) {
        stats.dynCall = (stats.dynCall ?? 0) + 1;
        return f.createCallExpression(P("fn_" + node.expression.name.text), undefined, [ts.visitNode(node.expression.expression, visit), ...node.arguments.map((a) => ts.visitNode(a, visit))]);
      }
    }
    if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "arguments") {
      return f.createCallExpression(P("argAt"), undefined, [f.createIdentifier("__arguments"), ts.visitNode(node.argumentExpression, visit)]);
    }
    // fn.length / fn.name on function-typed values -> __P.fnProp(fn, "length")
    if (ts.isPropertyAccessExpression(node) && (node.name.text === "length" || node.name.text === "name") && node.pos >= 0
        && !(node.parent && ts.isBinaryExpression(node.parent) && node.parent.left === node && node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken)) {
      let t; try { t = checker.getTypeAtLocation(node.expression); } catch {}
      const isFn = t && (t.getCallSignatures().length > 0 || t.symbol?.name === "Function") && !(t.flags & (F.Any | F.Unknown)) && t.getConstructSignatures().length === 0;
      if (isFn) { stats.fnProp = (stats.fnProp ?? 0) + 1; return f.createCallExpression(P("fnProp"), undefined, [ts.visitNode(node.expression, visit), f.createStringLiteral(node.name.text)]); }
    }
    // ES5 constructor functions: function F(this: T, a) {...}; F.prototype = P  ->  class F { constructor(a) {...} }
    const toCtor = (fn) => f.createConstructorDeclaration(undefined,
      fn.parameters.filter((p) => !(ts.isIdentifier(p.name) && p.name.text === "this")).map((p) => ts.visitNode(p, visit)),
      ts.visitNode(fn.body, visit));
    if (ts.isFunctionDeclaration(node) && node.name && protoTargets.has(node.name.text) && node.body) {
      stats.ctorFns++;
      return f.createClassDeclaration(node.modifiers?.filter((m) => m.kind === ts.SyntaxKind.ExportKeyword), node.name, undefined, undefined, [toCtor(node)]);
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && protoTargets.has(node.name.text) && node.initializer) {
      let init = node.initializer; while (ts.isAsExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
      if (ts.isFunctionExpression(init)) {
        stats.ctorFns++;
        return f.updateVariableDeclaration(node, node.name, undefined, undefined, f.createClassExpression(undefined, f.createIdentifier(node.name.text), undefined, undefined, [toCtor(init)]));
      }
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left)
        && node.left.name.text === "prototype" && ts.isIdentifier(node.left.expression) && protoTargets.has(node.left.expression.text)) {
      return f.createCallExpression(P("setClassProto"), undefined, [node.left.expression, ts.visitNode(node.right, visit)]);
    }
    if (ts.isPrivateIdentifier(node)) return f.createIdentifier("__priv_" + node.text.slice(1));
    // Only reached inside a function rewritten below (others don't reference it).
    if (ts.isIdentifier(node) && node.text === "arguments" && !(node.parent && ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)) return f.createIdentifier("__arguments");

    // function(a, b) { ...arguments... } -> function(...__arguments) { const [a, b] = __arguments; ... }
    if ((ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.body && usesArguments(node)) {
      const params = node.parameters.filter((p) => !(ts.isIdentifier(p.name) && p.name.text === "this"));
      const thisParam = node.parameters.filter((p) => ts.isIdentifier(p.name) && p.name.text === "this");
      const rest = f.createParameterDeclaration(undefined, f.createToken(ts.SyntaxKind.DotDotDotToken), "__arguments");
      const destructure = params.length
        ? [f.createVariableStatement(undefined, f.createVariableDeclarationList([
            f.createVariableDeclaration(f.createArrayBindingPattern(params.map((p) => f.createBindingElement(undefined, undefined, p.name))), undefined, undefined, f.createIdentifier("__arguments")),
          ], ts.NodeFlags.Let))]
        : [];
      const body = ts.visitEachChild(node.body, visit, ctx);
      const newBody = f.updateBlock(body, [...destructure, ...body.statements]);
      const newParams = [...thisParam, rest];
      if (ts.isMethodDeclaration(node)) return f.updateMethodDeclaration(node, node.modifiers, node.asteriskToken, ts.visitNode(node.name, visit), node.questionToken, node.typeParameters, newParams, node.type, newBody);
      return ts.isFunctionExpression(node)
        ? f.updateFunctionExpression(node, node.modifiers, node.asteriskToken, node.name, node.typeParameters, newParams, node.type, newBody)
        : f.updateFunctionDeclaration(node, node.modifiers, node.asteriskToken, node.name, node.typeParameters, newParams, node.type, newBody);
    }

    // /re/g -> __P.RegExp("re", "g")
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) {
      const text = node.text;
      const end = text.lastIndexOf("/");
      return f.createCallExpression(P("RegExp"), undefined, [f.createStringLiteral(text.slice(1, end)), f.createStringLiteral(text.slice(end + 1))]);
    }

    // Object.create(x) etc -> __P.Object_create(x)
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)) {
      const owner = node.expression.expression.text, name = node.expression.name.text;
      if (SHIM_STATIC[owner]?.includes(name)) {
        return f.createCallExpression(P(`${owner}_${name}`), undefined, node.arguments.map((a) => ts.visitNode(a, visit)));
      }
    }

    // new Array(n) -> __P.newArray(n)
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "Array" && node.arguments?.length === 1) {
      return f.createCallExpression(P("newArray"), undefined, [ts.visitNode(node.arguments[0], visit)]);
    }

    // { a, get b() {} } -> Object.defineProperty({ a }, "b", { get: function() {}, ... })
    if (ts.isObjectLiteralExpression(node) && node.properties.some((p) => ts.isGetAccessor(p) || ts.isSetAccessor(p))) {
      const plain = node.properties.filter((p) => !ts.isGetAccessor(p) && !ts.isSetAccessor(p));
      let expr = f.createObjectLiteralExpression(plain.map((p) => ts.visitNode(p, visit)), true);
      for (const acc of node.properties.filter((p) => ts.isGetAccessor(p) || ts.isSetAccessor(p))) {
        const key = ts.isIdentifier(acc.name) ? f.createStringLiteral(acc.name.text) : ts.isComputedPropertyName(acc.name) ? ts.visitNode(acc.name.expression, visit) : acc.name;
        const fn = f.createFunctionExpression(undefined, undefined, undefined, undefined,
          [f.createParameterDeclaration(undefined, undefined, "this", undefined, f.createKeywordTypeNode(ts.SyntaxKind.AnyKeyword)), ...acc.parameters],
          undefined, ts.visitNode(acc.body, visit));
        expr = f.createCallExpression(P("defineProperty"), undefined, [
          expr, key, f.createObjectLiteralExpression([
            f.createPropertyAssignment(ts.isGetAccessor(acc) ? "get" : "set", fn),
            f.createPropertyAssignment("enumerable", f.createTrue()),
            f.createPropertyAssignment("configurable", f.createTrue()),
          ]),
        ]);
      }
      return expr;
    }

    return ts.visitEachChild(node, visit, ctx);
  };
  let result = ts.visitNode(sf, visit);

  // Lua allows 200 locals per function; a module body is one function. Export private
  // top-level bindings of big modules so they become ____exports fields instead of locals.
  const isExported = (s) => s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  const bindable = (s) => ts.isVariableStatement(s) || ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s);
  const priv = result.statements.filter((s) => bindable(s) && !isExported(s) && !s.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword));
  const importBindings = result.statements.filter(ts.isImportDeclaration).reduce((n, i) => {
    const c = i.importClause; if (!c || c.isTypeOnly) return n;
    return n + (c.name ? 1 : 0) + (c.namedBindings ? (ts.isNamespaceImport(c.namedBindings) ? 1 : c.namedBindings.elements.length) : 0);
  }, 0);
  if (priv.length + importBindings > 90) {
    const exp = f.createModifier(ts.SyntaxKind.ExportKeyword);
    result = f.updateSourceFile(result, result.statements.map((s) => {
      if (!priv.includes(s)) return s;
      const mods = [exp, ...(s.modifiers ?? [])];
      if (ts.isVariableStatement(s)) return f.updateVariableStatement(s, mods, s.declarationList);
      if (ts.isFunctionDeclaration(s)) return f.updateFunctionDeclaration(s, mods, s.asteriskToken, s.name, s.typeParameters, s.parameters, s.type, s.body);
      return f.updateClassDeclaration(s, mods, s.name, s.typeParameters, s.heritageClauses, s.members);
    }));
  }
  return result;
};
