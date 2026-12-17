import babelParser from "@babel/eslint-parser";
import reactHooks from "eslint-plugin-react-hooks";

const languageOptions = {
  parser: babelParser,
  parserOptions: {
    requireConfigFile: false,
    ecmaVersion: "latest",
    sourceType: "module",
    ecmaFeatures: { jsx: true },
    babelOptions: {
      presets: [
        "@babel/preset-typescript",
        ["@babel/preset-react", { runtime: "automatic" }],
      ],
    },
  },
};

const noAsyncPromiseExecutor = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      asyncExecutor:
        "Promise executors must not be async. Errors thrown inside an async executor do not reject the promise; run the async work outside and call resolve/reject with its outcome.",
    },
  },
  create(context) {
    return {
      // #no-async-promise-executor
      "NewExpression[callee.name='Promise']"(node) {
        const executor = node.arguments[0];
        if (
          executor &&
          executor.type.endsWith("FunctionExpression") &&
          executor.async
        ) {
          context.report({ node: executor, messageId: "asyncExecutor" });
        }
      },
    };
  },
};

const noAsyncArrayCallback = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      asyncCallback:
        "Do not pass an async callback to .{{name}}(). The returned promise is ignored (forEach) or always truthy (filter/find/some/every). Use for...of with await, or Promise.all with .map().",
    },
  },
  create(context) {
    const checked = new Set([
      "forEach",
      "filter",
      "find",
      "findIndex",
      "some",
      "every",
    ]);
    return {
      // #no-async-array-callback
      CallExpression(node) {
        const callee = node.callee;
        if (
          callee.type !== "MemberExpression" ||
          callee.property.type !== "Identifier" ||
          !checked.has(callee.property.name)
        ) {
          return;
        }
        const callback = node.arguments[0];
        if (
          callback &&
          callback.type.endsWith("FunctionExpression") &&
          callback.async
        ) {
          context.report({
            node: callback,
            messageId: "asyncCallback",
            data: { name: callee.property.name },
          });
        }
      },
    };
  },
};

const noFloatingThen = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      floating:
        "A .then() with no rejection handler is left floating. Pass a second handler, chain .catch(), return/await the chain, or mark deliberate fire-and-forget with void.",
    },
  },
  create(context) {
    return {
      // #no-floating-then
      ExpressionStatement(node) {
        let current = node.expression;
        let handled = false;
        while (current && current.type === "CallExpression") {
          const callee = current.callee;
          if (
            callee.type !== "MemberExpression" ||
            callee.property.type !== "Identifier"
          ) {
            return;
          }
          if (
            callee.property.name === "catch" ||
            callee.property.name === "finally"
          ) {
            handled = true;
          }
          if (callee.property.name === "then") {
            if (current.arguments.length >= 2 || handled) return;
            context.report({ node: current, messageId: "floating" });
            return;
          }
          current = callee.object;
        }
      },
    };
  },
};
const noTestSkip = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      skipped: "Do not skip, focus, or silence tests with .{{modifier}}.",
    },
  },
  create(context) {
    const testApis = new Set(["test", "it", "describe", "suite"]);
    const modifiers = new Set(["skip", "only", "todo", "fixme"]);
    const chainProperties = new Set([
      "describe",
      "concurrent",
      "serial",
      "parallel",
    ]);

    function propertyName(member) {
      return member.computed ? member.property.value : member.property.name;
    }

    function testImport(identifier) {
      if (identifier.type !== "Identifier") return;
      let scope = context.sourceCode.getScope(identifier);
      while (scope) {
        const binding = scope.set.get(identifier.name);
        if (binding) {
          const definition = binding.defs[0];
          if (definition?.type !== "ImportBinding") return;
          const source = definition.parent.source.value;
          if (
            source === "vitest" ||
            source === "@playwright/test" ||
            source === "./fixture" ||
            source === "./fixture.ts"
          ) {
            return definition.node;
          }
          return;
        }
        scope = scope.upper;
      }
    }

    function isTestApi(node) {
      if (node.type === "Identifier") {
        return (
          testApis.has(node.name) ||
          testApis.has(testImport(node)?.imported?.name)
        );
      }
      if (node.type !== "MemberExpression") return false;
      const name = propertyName(node);
      return (
        (testApis.has(name) &&
          testImport(node.object)?.type === "ImportNamespaceSpecifier") ||
        (chainProperties.has(name) && isTestApi(node.object))
      );
    }

    return {
      // #no-test-skip
      MemberExpression(node) {
        const modifier = propertyName(node);
        if (modifiers.has(modifier) && isTestApi(node.object)) {
          context.report({
            node: node.property,
            messageId: "skipped",
            data: { modifier },
          });
        }
      },
    };
  },
};

// Suppressions rot: every eslint-disable* / @ts-expect-error carries a reason
// and an expiry date (`until YYYY-MM-DD`). An expired suppression fails the
// same way a missing one does — remove it or renew it.
const noUnjustifiedSuppression = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      unjustified:
        "Suppression '{{text}}' needs '-- <reason> until YYYY-MM-DD'. Remove it or renew it.",
      expired:
        "Suppression '{{text}}' expired ({{date}}). Remove it or renew it.",
    },
  },
  create(context) {
    function check(comment) {
      const text = comment.value.trim();
      const isSuppression =
        /^eslint-disable(?:-next-line|-line)?\b/.test(text) ||
        /@ts-expect-error\b/.test(text);
      if (!isSuppression) return;
      const short = text.slice(0, 60);
      if (!/--\s+\S/.test(text)) {
        context.report({
          node: comment,
          messageId: "unjustified",
          data: { text: short },
        });
        return;
      }
      const match = /\buntil\s+(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
      const date = match
        ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]))
        : null;
      const malformed =
        !match ||
        date.getUTCFullYear() !== +match[1] ||
        date.getUTCMonth() !== +match[2] - 1 ||
        date.getUTCDate() !== +match[3];
      if (malformed) {
        context.report({
          node: comment,
          messageId: "unjustified",
          data: { text: short },
        });
        return;
      }
      const now = new Date();
      const today = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
      );
      if (date.getTime() < today) {
        context.report({
          node: comment,
          messageId: "expired",
          data: { text: short, date: match[0] },
        });
      }
    }
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments())
          check(comment);
      },
    };
  },
};

const baseRestrictedSyntax = [
  {
    // #no-explicit-any
    selector: "TSAnyKeyword",
    message: "Do not use 'any'. Model the type you expect instead.",
  },
  {
    selector: "CallExpression[callee.name='useEffect']",
    message:
      "useEffect is banned here. Load data in a React Router loader, write in an action, derive state during render or in pure calculators, and run side effects in event handlers.",
  },
  {
    selector: "ImportDeclaration[source.value=/baobivanphat-v1|^@\\/app\\//]",
    message:
      "Never import or copy baobivanphat-v1 code or '@/app/*' aliases. Reference v1 strictly for UI layout; organize architecture after ERPNext.",
  },
  {
    selector: "ImportExpression[source.value=/baobivanphat-v1|^@\\/app\\//]",
    message:
      "Never dynamically import baobivanphat-v1 code or '@/app/*' aliases. Reference v1 strictly for UI layout; organize architecture after ERPNext.",
  },
];

const boundaryRootPatterns = [
  {
    group: ["**/app/**", "**/api/**", "**/scripts/**"],
    message:
      "Modules ship to the Worker and are discovered by the roots through import.meta.glob; a module cannot import app/, api/, or scripts/. (Tests may wire the app to assert behavior.)",
  },
];

export default [
  {
    ignores: [
      "node_modules/**",
      ".cloudflare/**",
      "drizzle/**",
      "test-results/**",
      "public/**",
    ],
  },
  {
    files: ["scripts/**/*.mjs"],
    rules: {
      "no-debugger": "error",
      "no-constant-binary-expression": "error",
      "no-dupe-keys": "error",
      "no-duplicate-case": "error",
      "no-self-compare": "error",
      "no-unreachable": "error",
      "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "smart"],
    },
  },
  {
    files: [
      "src/**/*.{ts,tsx}",
      "app/**/*.{ts,tsx}",
      "api/**/*.{ts,tsx}",
      "tests/**/*.{ts,tsx}",
    ],
    languageOptions,
    plugins: {
      local: {
        rules: {
          "no-test-skip": noTestSkip,
          "no-async-promise-executor": noAsyncPromiseExecutor,
          "no-async-array-callback": noAsyncArrayCallback,
          "no-floating-then": noFloatingThen,
          "no-unjustified-suppression": noUnjustifiedSuppression,
        },
      },
    },
    rules: {
      "local/no-unjustified-suppression": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}", "api/**/*.{ts,tsx}"],
    languageOptions,
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      "local/no-async-promise-executor": "error",
      "local/no-async-array-callback": "error",
      "local/no-floating-then": "error",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "no-restricted-syntax": ["error", ...baseRestrictedSyntax],
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message:
            "Browser code cannot read process.env. Read import.meta.env, or move the value behind a server loader.",
        },
        {
          object: "window",
          property: "fetch",
          message:
            "Use apiFetch from platform/public.ts instead of raw window.fetch.",
        },
        {
          object: "globalThis",
          property: "fetch",
          message:
            "Use apiFetch from platform/public.ts instead of raw globalThis.fetch.",
        },
      ],
      eqeqeq: ["error", "smart"],
      "no-var": "error",
      "prefer-const": "error",
      "no-debugger": "error",
      "no-constant-binary-expression": "error",
      "no-self-compare": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
    ignores: ["src/modules/platform/views/fit-page.ts", "**/*.test.{ts,tsx}"],
    languageOptions,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...baseRestrictedSyntax,
        {
          // #no-imperative-timers
          selector:
            "CallExpression[callee.name=/^(useLayoutEffect|setTimeout|setInterval|requestAnimationFrame|requestIdleCallback)$/], CallExpression[callee.property.name=/^(useLayoutEffect|setTimeout|setInterval|requestAnimationFrame|requestIdleCallback)$/]",
          message:
            "Imperative timer and layout hooks (useLayoutEffect, setTimeout, setInterval, requestAnimationFrame, requestIdleCallback) are banned in browser modules. Derive during render, act in handlers, or size SVG text via platform fit-page.ts.",
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
    ignores: [
      "src/modules/platform/views/read-json.ts",
      "src/modules/platform/views/read-json.test.ts",
    ],
    languageOptions,
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "fetch",
          message:
            "Use apiFetch from platform/public.ts instead of raw fetch().",
        },
      ],
    },
  },
  {
    files: ["src/modules/*/views/**/*.{ts,tsx}"],
    languageOptions,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "drizzle-orm",
              message:
                "Browser views cannot import drizzle-orm directly. Move DB queries to '../service/' and expose them via '../routes.ts'.",
            },
          ],
          patterns: [
            {
              group: [
                "**/service/**",
                "**/service",
                "**/schema/**",
                "**/schema",
                "**/schema.ts",
              ],
              message:
                "Browser views cannot import server service/ or schema.ts directly. Fetch via HTTP routes ('../routes.ts') or import pure types/helpers from '../model/' or '../public.ts'.",
            },
            ...boundaryRootPatterns,
          ],
        },
      ],
    },
  },
  {
    files: ["src/modules/*/model/**/*.{ts,tsx}"],
    languageOptions,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/views/**", "**/public*", "**/*.tsx"],
              message:
                "Pure domain model/ cannot import UI views, .tsx, or public barrels (Dune 1-way dependency).",
            },
            ...boundaryRootPatterns,
          ],
        },
      ],
    },
  },
  {
    files: [
      "tests/**/*.{ts,tsx}",
      "src/**/*.test.{ts,tsx}",
      "api/**/*.test.{ts,tsx}",
    ],
    languageOptions,
    rules: {
      "local/no-test-skip": "error",
    },
  },
  {
    files: ["tests/**/*.{ts,tsx}"],
    languageOptions,
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "TSAnyKeyword",
          message: "Do not use 'any' in tests. Use domain types or 'unknown'.",
        },
      ],
      "no-debugger": "error",
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["*baobivanphat-v1*"],
              message:
                "Do not import baobivanphat-v1 in tests. Import the module under test from its src/ or api/ path instead.",
            },
            {
              group: ["@/app/**"],
              message:
                "Do not import '@/app/*' aliases in tests. Import the module under test from its src/ or api/ path instead.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["tests/e2e/*.spec.ts"],
    languageOptions,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              // #fixture-only
              name: "@playwright/test",
              message:
                "Import test, expect, and Playwright types from './fixture.ts' so runtime/5xx guards run automatically.",
            },
          ],
          patterns: [
            {
              group: ["*baobivanphat-v1*"],
              message:
                "Do not import baobivanphat-v1 in e2e specs. Drive the app over HTTP through './fixture.ts' instead.",
            },
            {
              group: ["@/app/**"],
              message:
                "Do not import '@/app/*' aliases in e2e specs. Drive the app over HTTP through './fixture.ts' instead.",
            },
          ],
        },
      ],
    },
  },
  {
    // #boundary-app-root: the browser client reaches the server only over HTTP.
    files: ["app/**/*.{ts,tsx}"],
    languageOptions,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/api/**"],
              message:
                "Browser code in app/ cannot import the server in api/. Reach the server over HTTP with apiFetch from platform/public.ts.",
            },
            {
              group: ["**/scripts/**"],
              message:
                "The deployed browser bundle cannot import node tooling in scripts/.",
            },
          ],
        },
      ],
    },
  },
  {
    // #boundary-api-root: the Worker server never imports the browser entry or tooling.
    files: ["api/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    languageOptions,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/app/**"],
              message:
                "Server code in api/ cannot import the browser entry in app/. That would pull React and DOM code into the Worker.",
            },
            {
              group: ["**/scripts/**"],
              message:
                "The deployed Worker cannot import node tooling in scripts/.",
            },
          ],
        },
      ],
    },
  },
  {
    // #boundary-module-roots: discovery flows root -> module, never the reverse.
    // Scoped away from views/ and model/, whose own blocks now carry these
    // root patterns too — otherwise this later block would replace their
    // no-restricted-imports rules entirely (flat config: last block wins).
    files: ["src/modules/**/*.{ts,tsx}"],
    ignores: [
      "**/*.test.{ts,tsx}",
      "src/modules/*/views/**",
      "src/modules/*/model/**",
    ],
    languageOptions,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [...boundaryRootPatterns],
        },
      ],
    },
  },
  {
    // #boundary-server-client: server code must not depend on client UI values.
    files: [
      "src/modules/*/service/**/*.{ts,tsx}",
      "src/modules/*/routes.ts",
      "src/modules/*/schema.ts",
    ],
    ignores: ["**/*.test.{ts,tsx}"],
    languageOptions,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/views/**"],
              allowTypeImports: true,
              message:
                "Server code (service/, routes.ts, schema.ts) cannot import client UI values. Share wire shapes with 'import type' from a views .ts file, or move the value behind the module's public.ts.",
            },
            {
              group: ["**/entry", "**/entry.tsx"],
              message:
                "Server code (service/, routes.ts, schema.ts) cannot import a browser route entry. Move the shared value behind the module's public.ts.",
            },
          ],
        },
      ],
    },
  },
];
