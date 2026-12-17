import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it } from "vitest";

import ProductionPage from "./ProductionPage.tsx";
import type { ProductionBoardData, ProductionRights } from "./types.ts";

const rights: ProductionRights = {
  report: false,
  complete: false,
  correct: false,
  create: false,
  claim: false,
  cancel: false,
  priority: false,
  pause: false,
};

const board: ProductionBoardData = {
  columns: [
    { column: "draft", cards: [] },
    {
      column: "cut",
      cards: [
        {
          id: "order-1",
          orderCode: "SX-001",
          column: "cut",
          stage: "cut",
          productName: "Túi",
          customerName: null,
          origin: "stock",
          quantity: 10,
          unit: "piece",
          outputQuantity: 0,
          targetQuantity: null,
          laminateTargetSuggested: false,
          active: false,
          priority: false,
          paused: false,
          pauseReason: null,
          awaitingSettlement: false,
          createdAt: "2026-11-01T00:00:00.000Z",
        },
      ],
    },
  ],
};

it("offers standalone slitting on the Production board without order creation rights", () => {
  const router = createMemoryRouter(
    [{ id: "production", path: "/", Component: ProductionPage }],
    {
      hydrationData: {
        loaderData: {
          production: {
            allowed: true,
            role: "warehouse",
            rights,
            board,
            options: { salesOrders: [], stockProducts: [], materials: [] },
            history: [],
          },
        },
      },
    },
  );
  const html = renderToStaticMarkup(<RouterProvider router={router} />);

  expect(html).toContain("SX-001");
  expect(html).toContain('data-testid="production-slit-open"');
  expect(html).not.toContain('data-testid="production-create-open"');
  expect(html).not.toContain('data-testid="slit-submit-btn"');
});
