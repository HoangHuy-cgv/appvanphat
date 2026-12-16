import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PurchaseLedgerRows } from "./drawer-shared.tsx";

function render(paid: number | undefined, isCancelled: boolean): string {
  return renderToStaticMarkup(
    <PurchaseLedgerRows
      subtotal={25_000_000}
      vat={2_000_000}
      total={27_000_000}
      paid={paid}
      isCancelled={isCancelled}
      testPrefix="po"
    />,
  );
}

describe("PurchaseLedgerRows payable", () => {
  it("shows total minus paid for an open order", () => {
    expect(render(7_000_000, false)).toContain(
      'data-testid="po-payable">20.000.000 đ<',
    );
  });

  it("shows zero payable for a cancelled order, matching the backend rule", () => {
    expect(render(0, true)).toContain('data-testid="po-payable">0 đ<');
  });
});
