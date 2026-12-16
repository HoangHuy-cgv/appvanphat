import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const modulePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/e2e-port.mjs",
);

function run(body: string) {
  const href = pathToFileURL(modulePath).href;
  const source = `const m = await import(${JSON.stringify(href)});\n${body}`;
  return spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    encoding: "utf8",
  });
}

describe("e2e port selection", () => {
  it("puts each CI run in its own 20-port band and leaves a local run at the base", () => {
    const result = run(`
      console.log(JSON.stringify({
        a: m.portOffset("1000003"),
        b: m.portOffset("1000004"),
        local: m.portOffset(undefined),
      }));
    `);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ a: 60, b: 80, local: 0 });
  });

  it("skips a taken port and the reserved dev port", async () => {
    const result = run(`
      const taken = new Set([5115, 5116]);
      const first = await m.pickPort(5115, async (port) => !taken.has(port));
      const reserved = await m.pickPort(5172, async (port) => port !== 5172);
      console.log(JSON.stringify({ first, reserved }));
    `);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ first: 5117, reserved: 5174 });
  });

  it("skips ports fetch and Chromium refuse (6665-6669) for the next safe one", () => {
    const result = run(`
      const free = await m.pickPort(6665, async () => true);
      const base = await m.pickPort(5115, async () => true);
      console.log(JSON.stringify({ free, base }));
    `);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ free: 6670, base: 5115 });
  });

  it("recognises the bind-failure lines a taken port prints", () => {
    const result = run(`
      console.log(JSON.stringify([
        m.isPortTaken("Port 5115 is already in use"),
        m.isPortTaken("listen EADDRINUSE: address already in use"),
        m.isPortTaken("VITE v8.3.5 ready in 11399 ms"),
      ]));
    `);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([true, true, false]);
  });
});
