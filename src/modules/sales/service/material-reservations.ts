import { readBomLines } from "../../catalog/public.ts";
import { requiredMicros, type Env } from "../../platform/public.ts";
import { reserveMaterialStatement } from "../../supply/public.ts";
import type { StoredLine } from "./order-view.ts";

export async function reservationStatements(
  env: Env,
  lines: readonly StoredLine[],
  orderState: "draft" | "sale",
): Promise<D1PreparedStatement[]> {
  const eligible = lines.filter(
    (line) =>
      line.productGroup === "laminated_pouch" && line.route === "in_house",
  );
  const boms = await readBomLines(
    env,
    eligible.map((line) => line.productId),
  );
  return eligible.flatMap((line) =>
    (boms.get(line.productId) ?? []).map((bom) =>
      reserveMaterialStatement(
        env,
        line,
        bom.materialId,
        requiredMicros(bom.quantityMicros, line.quantityMicros),
        orderState,
      ),
    ),
  );
}
