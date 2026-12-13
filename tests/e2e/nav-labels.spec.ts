import { establishSession, expect, resetFixture, test } from "./fixture.ts";

const DIRECTOR = "0901000003";

// From the retired `control-v3 labels` check: `/blowing` and
// `/blowing-documents` land on headings carrying entry label plus unit.
const VIEW_TITLES: Record<string, { declared: string; headings: string[] }> = {
  "/blowing": { declared: "Sổ quỹ", headings: ["Sổ quỹ Máy thổi"] },
  "/blowing-documents": {
    declared: "Chứng từ",
    headings: ["Chứng từ Máy thổi"],
  },
};

function norm(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

test("nav labels match the screens the sidebar offers", async ({
  browser,
  request,
}) => {
  await resetFixture(request);
  const context = await browser.newContext();
  const page = await context.newPage();
  await establishSession(page, DIRECTOR);

  await page.goto("/");
  const links = page.locator("aside.sidebar nav a[href^='/']");
  await expect(links.first()).toBeVisible();
  const entries = await links.evaluateAll((nodes) => [
    ...new Map<string, string>(
      nodes.map((node): [string, string] => [
        (node.getAttribute("href") ?? "/").split("?")[0] ?? "/",
        (node.textContent ?? "").replace(/\s+/g, " ").trim(),
      ]),
    ).entries(),
  ]);
  expect(entries.length).toBeGreaterThan(0);
  for (const [route, label] of entries) {
    await page.goto(route);
    const heading = await page.locator("main h1").first().innerText();
    const accepted = VIEW_TITLES[route];
    const match =
      norm(label) === norm(heading) ||
      (accepted !== undefined &&
        norm(accepted.declared) === norm(label) &&
        accepted.headings.some(
          (title: string) => norm(title) === norm(heading),
        ));
    expect(
      match,
      `${route}: sidebar says ${label} but landed on ${heading}`,
    ).toBe(true);
  }
  await context.close();

  const anon = await browser.newContext();
  const signIn = await anon.newPage();
  await signIn.goto("/sign-in");
  await expect(signIn.locator("main h1").first()).toHaveText("Đăng nhập");
  await anon.close();
});
