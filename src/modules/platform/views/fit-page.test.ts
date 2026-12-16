import { describe, expect, it } from "vitest";
import { computeFit, fitRows } from "./fit-page.ts";

describe("computeFit", () => {
  it("sizes the page from the frame and clamps it", () => {
    const thead = 37;
    const ten = computeFit(thead + 6 + 49 * 10, thead);
    expect(ten.pageSize).toBe(10);
    expect(ten.padY).toBeCloseTo(13.5);

    const minFrame = computeFit(thead + 6 + 49 * 3, thead);
    expect(minFrame.pageSize).toBe(8);
    expect(minFrame.padY).toBe(10);

    const maxFrame = computeFit(thead + 6 + 49 * 40, thead);
    expect(maxFrame.pageSize).toBe(30);
    expect(maxFrame.padY).toBe(16);
  });

  it("returns the minimum page when the frame has no room", () => {
    expect(computeFit(10, 37)).toEqual({ pageSize: 8, padY: 0 });
  });
});

describe("fitRows", () => {
  const thead = 37;
  const tenRows = Array.from({ length: 10 }, () => ({
    content: 21,
    detail: false,
  }));

  it("keeps the plain-table page and pad when there is no detail row", () => {
    const frame = thead + 6 + 49 * 10;
    expect(fitRows(frame, thead, tenRows, 10)).toEqual({
      pageSize: 10,
      padY: 14,
    });
  });

  it("recomputes comfortable pageSize and padY instead of staying stuck at stale previousPageSize", () => {
    const nineteenRows = Array.from({ length: 19 }, () => ({
      content: 21,
      detail: false,
    }));
    const fitted = fitRows(600, thead, nineteenRows, 19);
    expect(fitted.pageSize).toBeLessThan(19);
    expect(fitted.pageSize).toBe(11);
    expect(fitted.padY).toBeGreaterThanOrEqual(10);
    expect(fitted.padY).toBeLessThanOrEqual(16);
  });

  it("reserves a nested detail row instead of counting it as a content row", () => {
    const frame = thead + 6 + 49 * 10;
    const plain = fitRows(frame, thead, tenRows, 10);
    const nested = fitRows(
      frame,
      thead,
      [{ content: 160, detail: true }, ...tenRows],
      10,
    );
    expect(nested.pageSize).toBeLessThan(plain.pageSize);
    expect(nested.padY).toBeGreaterThanOrEqual(10);
  });

  it("reduces parent pageSize and keeps padY >= 10 when multiple detail rows are expanded", () => {
    const plain = fitRows(600, thead, tenRows, 10);
    const multiDetail = fitRows(
      600,
      thead,
      [
        { content: 120, detail: true },
        { content: 120, detail: true },
        { content: 120, detail: true },
        ...tenRows,
      ],
      10,
    );
    expect(multiDetail.pageSize).toBeLessThan(plain.pageSize);
    expect(multiDetail.padY).toBeGreaterThanOrEqual(10);

    const overflowDetail = fitRows(
      600,
      thead,
      [
        { content: 160, detail: true },
        { content: 160, detail: true },
        { content: 160, detail: true },
        { content: 160, detail: true },
        ...tenRows,
      ],
      10,
    );
    expect(overflowDetail.pageSize).toBe(1);
    expect(overflowDetail.padY).toBe(10);
  });
});
