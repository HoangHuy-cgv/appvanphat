import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { GeneralNote } from "./GeneralNote.tsx";

const importLine =
  "Nhập Phase4 · DH-AR-EZ · Phát sinh T12 — cọc trước mở kỳ 01/12 đã thu 100.164.600";

function render(note: string) {
  return renderToStaticMarkup(
    <GeneralNote note={note} testId="general-note" />,
  );
}

describe("general note display", () => {
  it("omits a standalone imported prepaid-policy line", () => {
    expect(render(importLine)).toBe("");
  });

  it("renders an exception next to the legacy line in the neutral row", () => {
    const html = render(`${importLine}\r\nGiao ngoài giờ tại cổng phụ.`);
    expect(html).toContain('class="order-note-inline"');
    expect(html).toContain("Giao ngoài giờ tại cổng phụ.");
    expect(html).not.toContain(importLine);
  });

  it.each([
    "Cọc trước khi mở kỳ.",
    "cọc trước mở kỳ 01/12 đã thu 100.164.600",
    "Phát sinh T12 — cọc trước mở kỳ 01/12 đã thu 100.164.600",
    "Nhập Phase4 · DH-AR-EZ · Phát sinh T12 — giao ngoài giờ",
  ])("preserves a note outside the full import format (%s)", (note) => {
    expect(render(note)).toContain(note);
  });
});
