import type { QuotationView } from "../model/quotation.ts";
import { parseGroupedInput } from "../../platform/public.ts";
import { isCustomQuoteGroup } from "./quotation-frame.ts";
import { parseThousands, type PriceInputRow } from "./QuotationSpecCockpit.tsx";

export function buildPricePayload(
  quote: QuotationView,
  priceInputs: Record<string, PriceInputRow>,
  cylQtyInput: string,
  cylPriceInput: string,
  plateFeeInput: string,
): string {
  const isCustom = isCustomQuoteGroup(quote.productGroup);
  const first = quote.lines[0];
  const defaultUnitPrice = first
    ? parseThousands(priceInputs[first.id]?.unitPrice ?? "")
    : 0;
  const defaultMoq = first
    ? parseThousands(
        priceInputs[first.id]?.moq ?? String(first.quantity || 1000),
      )
    : 1000;

  const lines = quote.lines.map((line) => {
    const explicitPrice = priceInputs[line.id]?.unitPrice;
    const explicitMoq = priceInputs[line.id]?.moq;
    const priceNum =
      explicitPrice !== undefined && explicitPrice !== ""
        ? parseThousands(explicitPrice)
        : isCustom
          ? defaultUnitPrice
          : 0;
    const moqNum =
      explicitMoq !== undefined && explicitMoq !== ""
        ? parseThousands(explicitMoq)
        : isCustom
          ? defaultMoq || line.quantity || 1000
          : line.quantity || 1000;
    return {
      lineId: line.id,
      unitPrice: priceNum > 0 ? priceNum : "",
      moq: moqNum > 0 ? moqNum : line.quantity || 1000,
    };
  });
  return JSON.stringify({
    lines,
    ...(quote.printType === "rotogravure" && quote.hasCylinder === false
      ? {
          cylinderQuantity: cylQtyInput || quote.colorCount || 1,
          cylinderUnitPrice: parseThousands(cylPriceInput),
        }
      : {}),
    ...(quote.printType === "offset"
      ? { plateFee: parseThousands(plateFeeInput) }
      : {}),
  });
}

export function buildConvertPayload(
  quote: QuotationView,
  convertQty: Record<string, string>,
  convertBrand: string,
): string {
  const quantities: Record<string, number> = {};
  for (const line of quote.lines) {
    const raw = convertQty[line.id] ?? String(line.moq ?? line.quantity);
    quantities[line.id] = Number(parseGroupedInput(raw, true));
  }
  return JSON.stringify({
    ...(quote.productGroup === "single_film_pouch"
      ? { brand: convertBrand }
      : {}),
    quantities,
  });
}
