import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const authViews = new Set([
  "src/modules/access/views/SignInPage.tsx",
  "src/modules/access/views/ChangePasswordPage.tsx",
]);

test("module views reserve boxed inputs for auth and use open form sections", () => {
  const files = globSync("src/modules/**/views/**/*.{tsx,css}").sort();
  const violations: string[] = [];

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    if (file.endsWith(".tsx")) {
      if (/<fieldset(?=[\s/>])/i.test(source)) {
        violations.push(`${file}: fieldset`);
      }
      if (
        !authViews.has(file) &&
        /(?<![\w-])field__input(?![\w-])/.test(source)
      ) {
        violations.push(`${file}: boxed field__input`);
      }
    }

    if (file.endsWith("/production/views/production.css")) {
      const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, selector = "", declarations = ""] of css.matchAll(
        /([^{}]+)\{([^{}]*)\}/g,
      )) {
        const targetsControl =
          /\.production-form(?![\w-])/.test(selector) &&
          /(?<![\w-])(?:input|select|\.inline-field(?:__input|__select)?)(?![\w-])/.test(
            selector,
          );
        const borders = new Set<string>();
        for (const [, property = "", value = ""] of declarations.matchAll(
          /(?:^|;)\s*border([-\w]*)\s*:([^;]+)/gi,
        )) {
          if (/^(?:0(?:[a-z%]+)?|none|hidden)(?:\s|!|$)/i.test(value.trim())) {
            continue;
          }
          borders.add(property.replace(/-(?:width|style)$/i, "").toLowerCase());
        }
        const allSides =
          (borders.has("-inline") ||
            ["-inline-start", "-inline-end"].every((side) =>
              borders.has(side),
            )) &&
          (borders.has("-block") ||
            ["-block-start", "-block-end"].every((side) => borders.has(side)));
        const physicalSides = ["-top", "-right", "-bottom", "-left"].every(
          (side) => borders.has(side),
        );
        if (targetsControl && (borders.has("") || allSides || physicalSides)) {
          violations.push(`${file}: full border on ${selector.trim()}`);
        }
      }
    }
  }

  expect(files.length).toBeGreaterThan(0);
  expect(violations).toEqual([]);
});
