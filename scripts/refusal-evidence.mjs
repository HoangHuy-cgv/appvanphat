import fs from "node:fs";
import path from "node:path";
import { transformSync } from "@babel/core";

const isFunction = (p) =>
  p.isArrowFunctionExpression() || p.isFunctionExpression();

function importedFrom(p) {
  if (!p?.isIdentifier()) return;
  const binding = p.scope.getBinding(p.node.name);
  if (binding?.path.parentPath?.isImportDeclaration())
    return binding.path.parentPath.node.source.value;
}

function testCall(p, names) {
  return (
    p?.isCallExpression() &&
    names.includes(p.node.callee.name) &&
    /^(vitest|@playwright\/test|\.\/fixture\.ts)$/.test(
      importedFrom(p.get("callee")) ?? "",
    )
  );
}

function testRegistration(p) {
  if (testCall(p, ["it", "test"])) return true;
  const each = p?.isCallExpression() && p.get("callee");
  return (
    each &&
    each.isCallExpression() &&
    each.node.callee.property?.name === "each" &&
    /^(it|test)$/.test(each.node.callee.object?.name ?? "") &&
    importedFrom(each.get("callee.object")) === "vitest"
  );
}

function activeTest(p) {
  const test = p.findParent(
    (ancestor) => isFunction(ancestor) && testRegistration(ancestor.parentPath),
  );
  if (!test) return false;
  const disabled = p.findParent(
    (ancestor) =>
      ancestor.isCallExpression() &&
      /^(skip|fixme|todo|skipIf|runIf|only)$/.test(
        ancestor.node.callee.property?.name ?? "",
      ),
  );
  if (disabled) return false;

  for (let child = p; child !== test; child = child.parentPath) {
    const parent = child.parentPath;
    if (
      parent.isIfStatement() &&
      parent.get("test").isBooleanLiteral() &&
      child.key === (parent.node.test.value ? "alternate" : "consequent")
    )
      return false;
    if (
      isFunction(child) &&
      !(
        parent.isCallExpression() &&
        /^(step|forEach|map|property|asyncProperty)$/.test(
          parent.node.callee.property?.name ?? "",
        )
      )
    )
      return false;
  }
  const body = test.get("body");
  return (
    !body.isBlockStatement() ||
    !body
      .get("body")
      .some(
        (line) =>
          line.isExpressionStatement() &&
          line.get("expression").isCallExpression() &&
          /^(it|test)$/.test(line.node.expression.callee.object?.name ?? "") &&
          /^(skip|fixme)$/.test(
            line.node.expression.callee.property?.name ?? "",
          ) &&
          (line.node.expression.arguments.length === 0 ||
            line.node.expression.arguments[0].value === true),
      )
  );
}

const fields = new Set(["code", "error", "reason", "refusal"]);

function expectedCode(p, field, labels) {
  if (p?.isIdentifier()) {
    const binding = p.scope.getBinding(p.node.name);
    if (
      binding?.constant &&
      binding.path.isVariableDeclarator() &&
      binding.path.get("init").isStringLiteral()
    )
      return expectedCode(binding.path.get("init"), field, labels);
  }
  if (p?.isStringLiteral())
    return field ? p.node.value : labels.get(p.node.value);
  if (
    p?.isCallExpression() &&
    p.node.callee.name === "labelFor" &&
    importedFrom(p.get("callee"))?.includes("labels")
  ) {
    return p.node.arguments[1]?.value;
  }
  if (p?.isMemberExpression() && p.node.property.type === "Identifier") {
    const origin = importedFrom(p.get("object"));
    if (
      origin?.includes("labels") ||
      (p.node.object.name === "EMPLOYEE_LABEL" &&
        origin?.endsWith("/access/public.ts"))
    )
      return p.node.property.name;
    const object = p.scope.getBinding(p.node.object.name)?.path.get("init");
    const value = object?.isObjectExpression()
      ? object
          .get("properties")
          .find((entry) => entry.node.key?.name === p.node.property.name)
      : undefined;
    if (value?.isObjectProperty())
      return expectedCode(value.get("value"), field, labels);
  }
}

function* expectedCodes(p, field, labels) {
  p = p.isTSAsExpression() ? p.get("expression") : p;
  const code = expectedCode(p, field, labels);
  if (code) yield code;
  if (
    p.isCallExpression() &&
    p.node.callee.property?.name === "objectContaining" &&
    p.node.callee.object?.name === "expect" &&
    p.node.arguments.length
  )
    yield* expectedCodes(p.get("arguments")[0], field, labels);
  if (p.isObjectExpression()) {
    for (const entry of p.get("properties")) {
      if (entry.isObjectProperty())
        yield* expectedCodes(
          entry.get("value"),
          fields.has(entry.node.key.name),
          labels,
        );
    }
  }
}

function observed(p, file, root, visited = new Set(), inputs = new Map()) {
  if (!p?.node || visited.has(p.node)) return false;
  visited.add(p.node);
  if (
    p.isAwaitExpression() ||
    p.isTSAsExpression() ||
    p.isTSNonNullExpression()
  )
    return observed(
      p.get(p.isAwaitExpression() ? "argument" : "expression"),
      file,
      root,
      visited,
      inputs,
    );
  if (p.isMemberExpression())
    return observed(p.get("object"), file, root, visited, inputs);
  if (p.isObjectExpression())
    return p
      .get("properties")
      .some((entry) =>
        observed(
          entry.get(entry.isSpreadElement() ? "argument" : "value"),
          file,
          root,
          visited,
          inputs,
        ),
      );
  if (p.isLogicalExpression({ operator: "??" }))
    return observed(p.get("left"), file, root, visited, inputs);
  if (p.isConditionalExpression())
    return (
      observed(p.get("consequent"), file, root, visited, inputs) ||
      observed(p.get("alternate"), file, root, visited, inputs)
    );
  if (p.isJSXElement()) {
    const tag = p.node.openingElement.name.name;
    return Boolean(
      p.scope
        .getBinding(tag)
        ?.path.parentPath?.node.source?.value?.startsWith("."),
    );
  }
  if (p.isArrayExpression())
    return p
      .get("elements")
      .some((element) => observed(element, file, root, visited, inputs));
  if (p.isIdentifier()) {
    const binding = p.scope.getBinding(p.node.name);
    if (inputs.has(binding))
      return observed(inputs.get(binding), file, root, visited, inputs);
    if (!binding) return false;
    if (
      binding.kind === "param" &&
      testRegistration(binding.scope.path.parentPath)
    )
      return (
        path.relative(root, file).startsWith("tests/e2e/") &&
        /^(page|request|browser)$/.test(p.node.name)
      );
    if (binding.path.isVariableDeclarator()) {
      if (binding.constant)
        return observed(binding.path.get("init"), file, root, visited, inputs);
      if (binding.constantViolations.length === 1 && !binding.path.node.init)
        return observed(
          binding.constantViolations[0].get("right"),
          file,
          root,
          visited,
          inputs,
        );
    }
  }
  if (!p.isCallExpression()) return false;
  const callee = p.get("callee");
  if (callee.isMemberExpression()) {
    const receiver = callee.get("object");
    const binding =
      receiver.isIdentifier() && receiver.scope.getBinding(receiver.node.name);
    if (receiver.node.name === "Promise" && callee.node.property.name === "all")
      return observed(p.get("arguments")[0], file, root, visited, inputs);
    if (
      binding?.kind === "param" &&
      testRegistration(binding.scope.path.parentPath) &&
      path.relative(root, file).startsWith("tests/e2e/") &&
      /^(page|request|browser)$/.test(receiver.node.name)
    )
      return true;
    if (callee.node.property.name === "find" && importedFrom(receiver)) {
      return (
        importedFrom(receiver).startsWith(".") &&
        path.relative(root, file).startsWith("src/")
      );
    }
    return observed(receiver, file, root, visited, inputs);
  }
  const binding = callee.isIdentifier()
    ? callee.scope.getBinding(callee.node.name)
    : undefined;
  if (inputs.has(binding)) {
    const callback = inputs.get(binding);
    return (
      isFunction(callback) &&
      observed(callback.get("body"), file, root, visited, inputs)
    );
  }
  const declaration = binding?.path;
  const helper = declaration?.isVariableDeclarator()
    ? declaration.get("init")
    : declaration;
  if (
    binding?.constant &&
    helper?.isMemberExpression() &&
    helper.node.property.name === "handler"
  )
    return observed(helper, file, root, visited, inputs);
  if (helper && (helper.isFunctionDeclaration() || isFunction(helper))) {
    inputs = new Map(inputs);
    helper.get("params").forEach((param, i) => {
      if (param.isIdentifier() && p.node.arguments[i])
        inputs.set(
          param.scope.getBinding(param.node.name),
          p.get("arguments")[i],
        );
    });
    const body = helper.get("body");
    if (!body.isBlockStatement())
      return observed(body, file, root, visited, inputs);
    return body.get("body").some((statement) => {
      if (statement.isReturnStatement())
        return observed(statement.get("argument"), file, root, visited, inputs);
      if (!statement.isTryStatement() || !statement.node.handler) return false;
      const catchesCode = statement.node.handler.body.body.some(
        (line) =>
          (line.type === "ReturnStatement" &&
            fields.has(
              (line.argument?.consequent ?? line.argument)?.property?.name,
            )) ||
          (line.type === "IfStatement" &&
            fields.has(line.consequent.argument?.property?.name)),
      );
      return (
        catchesCode &&
        statement
          .get("block.body")
          .some(
            (line) =>
              line.isExpressionStatement() &&
              observed(line.get("expression"), file, root, visited, inputs),
          )
      );
    });
  }
  const origin = importedFrom(callee);
  if (!origin) return false;
  if (
    origin === "react-dom/server" &&
    callee.node.name === "renderToStaticMarkup"
  )
    return observed(p.get("arguments")[0], file, root, visited, inputs);
  const target = origin.startsWith("@/")
    ? path.resolve(root, "src", origin.slice(2))
    : origin.startsWith(".")
      ? path.resolve(path.dirname(file), origin)
      : "";
  const rel = path.relative(root, target || root);
  return (
    /^(src|api|app)\//.test(rel) &&
    !/(?:\.test\.|\/testing\/|\/labels\/)/.test(rel) &&
    [
      target,
      target + ".ts",
      target + ".tsx",
      path.join(target, "index.ts"),
    ].some((candidate) =>
      fs.statSync(candidate, { throwIfNoEntry: false })?.isFile(),
    )
  );
}

export function refusalEvidence(root, tests, read, labels) {
  const codes = new Set();
  for (const test of tests) {
    const file = path.join(root, test);
    transformSync(read(test), {
      filename: file,
      configFile: false,
      babelrc: false,
      code: false,
      parserOpts: { plugins: ["typescript", "jsx"] },
      plugins: [
        () => ({
          visitor: {
            CallExpression(p) {
              const callee = p.get("callee");
              if (!callee.isMemberExpression() || p.node.arguments.length < 1)
                return;
              const matcher = callee.node.property.name;
              if (
                !/^(toBe|toEqual|toStrictEqual|toMatchObject|toHaveText|toContainText|toContain|toThrow)$/.test(
                  matcher,
                )
              )
                return;
              let expect = callee.get("object");
              if (
                expect.isMemberExpression() &&
                /^(resolves|rejects)$/.test(expect.node.property.name)
              )
                expect = expect.get("object");
              if (!testCall(expect, ["expect"]) || !activeTest(p)) return;
              const actual = expect.get("arguments")[0];
              if (
                !actual?.node ||
                actual.isObjectExpression() ||
                !observed(
                  isFunction(actual) && matcher === "toThrow"
                    ? actual.get("body")
                    : actual,
                  file,
                  root,
                )
              )
                return;
              const field = !/Text$/.test(matcher);
              for (const code of expectedCodes(
                p.get("arguments")[0],
                field,
                labels,
              ))
                codes.add(code);
            },
          },
        }),
      ],
    });
  }
  return codes;
}
