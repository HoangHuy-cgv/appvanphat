import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { PrepEntry } from "../model/material-prep.ts";
import { MaterialPrepSheet } from "./MaterialPrepSheet.tsx";

const pending: PrepEntry = {
  status: "pending",
  note: null,
  widthMm: null,
  purchaseOrderCode: null,
};

function render(
  props: Partial<React.ComponentProps<typeof MaterialPrepSheet>>,
) {
  return renderToStaticMarkup(
    <MaterialPrepSheet
      prep={{
        printedFilm: pending,
        plainFilmSlitting: pending,
        bottomFilm: pending,
      }}
      cuttingReady={false}
      canEdit
      pending={false}
      onSave={vi.fn()}
      {...props}
    />,
  );
}

describe("MaterialPrepSheet slitting", () => {
  it("shows the slitting action and prefills the recorded code without marking film ready", () => {
    const html = render({ onSlit: vi.fn(), slitCode: "KK-001" });
    expect(html).toMatch(
      /type="button"[^>]*data-testid="material-prep-slit-open"/,
    );
    expect(html).toContain("Đã ghi chia cuộn KK-001");
    expect(html).toContain('name="note" value="Đã chia cuộn KK-001"');
    expect(html).not.toContain("Đủ ghép thân");
    expect(html).not.toContain("Đủ cắt túi");
  });

  it("preserves an operator's note when a split has been recorded", () => {
    const html = render({
      prep: {
        printedFilm: pending,
        plainFilmSlitting: { ...pending, note: "Chờ kiểm tra" },
        bottomFilm: pending,
      },
      slitCode: "KK-001",
    });
    expect(html).toContain('name="note" value="Chờ kiểm tra"');
    expect(html).not.toContain('name="note" value="Đã chia cuộn KK-001"');
    expect(html).not.toContain('data-testid="material-prep-slit-open"');
  });
});
