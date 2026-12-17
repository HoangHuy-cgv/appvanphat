import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { FilmSlitDrawer } from "./FilmSlitDrawer.tsx";

const source = {
  id: "film-1",
  name: "PET",
  widthMm: 1000,
  closingQuantity: 2000,
};

function render(
  props: Partial<React.ComponentProps<typeof FilmSlitDrawer>> = {},
) {
  return renderToStaticMarkup(
    <FilmSlitDrawer
      candidates={[source]}
      loadError=""
      order={null}
      orders={[]}
      initialWidth={null}
      onClose={vi.fn()}
      onSlitted={vi.fn()}
      {...props}
    />,
  );
}

describe("FilmSlitDrawer", () => {
  it("shows the fixed order and derives a retained offcut from its starting width", () => {
    const html = render({
      order: { id: "order-1", code: "SX-001" },
      initialWidth: 800,
    });
    expect(html).toContain("<strong>SX-001</strong>");
    expect(html).not.toContain("Chia độc lập");
    expect(html).toContain("Dư 200mm");
    expect(html).toMatch(/data-testid="slit-keep-offcut-checkbox" checked/);
    expect(html).toContain('max="200"');
  });

  it("defaults to a standalone split and offers an optional work order", () => {
    const html = render({
      orders: [{ id: "order-2", code: "SX-002" }],
      initialWidth: 950,
    });
    expect(html).toContain(
      '<option value="" selected="">Chia độc lập</option>',
    );
    expect(html).toContain('<option value="order-2">SX-002</option>');
    expect(html).toContain('value="film-1" selected=""');
    expect(html).toContain("Dư 50mm");
    expect(html).not.toMatch(/data-testid="slit-keep-offcut-checkbox" checked/);
  });

  it("distinguishes loading, empty stock and a failed source request", () => {
    const loading = render({ candidates: null });
    const empty = render({ candidates: [] });
    const error = render({
      candidates: null,
      loadError: "Không tải được cuộn màng nguồn.",
    });
    expect(loading).toContain("Đang tải cuộn nguồn");
    expect(empty).toContain("Kho Vạn Phát hết cuộn nguồn phù hợp");
    expect(error).toContain("Không tải được cuộn màng nguồn.");
    expect(error).not.toContain("Đang tải cuộn nguồn");
    for (const html of [loading, empty, error]) {
      expect(html).toMatch(/data-testid="slit-submit-btn" disabled/);
    }
  });
});
