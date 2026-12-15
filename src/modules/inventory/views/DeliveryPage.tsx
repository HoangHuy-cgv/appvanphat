import { useLoaderData, useRevalidator } from "react-router";

import { labelFor } from "../../../labels/index.ts";
import { readScreenMe, ScreenRefusal } from "../../access/public.ts";
import { apiFetch, readJson } from "../../platform/public.ts";
import { DeliveryPanel } from "./DeliveryPanel.tsx";
import type { DeliveryBoard } from "./shapes.ts";

export type DeliveryLoaderData =
  | { allowed: false }
  | {
      allowed: true;
      board: DeliveryBoard;
    };

export async function deliveryLoader(): Promise<DeliveryLoaderData> {
  const [me, response] = await Promise.all([
    readScreenMe("delivery"),
    apiFetch("/api/inventory/deliveries"),
  ]);
  if (me === null || !response.ok) return { allowed: false };
  const board = await readJson<DeliveryBoard>(response);
  return { allowed: true, board };
}

export default function DeliveryPage() {
  const data = useLoaderData<typeof deliveryLoader>();
  const revalidator = useRevalidator();

  if (!data.allowed) {
    return <ScreenRefusal screen="delivery" />;
  }

  return (
    <div className="page page--inventory" data-testid="delivery-page">
      <title>{labelFor("screen", "delivery")}</title>
      <h1 className="page__title sr-only">{labelFor("screen", "delivery")}</h1>
      <DeliveryPanel
        board={data.board}
        onChanged={async () => {
          revalidator.revalidate();
        }}
      />
    </div>
  );
}
