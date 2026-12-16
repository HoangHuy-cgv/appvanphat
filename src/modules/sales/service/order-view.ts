import {
  isCompleted,
  isLineFull,
  isPrinted,
  isSingleRoute,
  lineGoodsFromMicros,
  lineLedger,
  linesGoodsTotal,
  microsToQuantity,
  needsBrand,
  orderPrintType,
  orderProductGroup,
  orderTotal,
  requiredDeposit,
  settledQuantityMicros,
  settlementTotal,
  toolTotal,
  type LineProduction,
  type OrderLineView,
  type PaymentMode,
  type OrderState,
  type OrderType,
  type OrderView,
  type PrintType,
  type ProductGroup,
  type LiveChild,
  type Route,
} from "../model/order.ts";
import {
  approvedChargeBase,
  type ToolChargeView,
} from "../model/tool-charge.ts";

export type StoredOrder = {
  id: string;
  code: string;
  quotationId: string | null;
  customerId: string;
  brand: string | null;
  paymentMode: PaymentMode;
  vatRate: number;
  orderType: OrderType | null;
  designFileKey: string | null;
  state: OrderState;
  createdAt: Date;
  liveChildren: LiveChild[];
  invoiced: boolean;
  invoiceNumber: string | null;
  note: string | null;
  cylinderQuantity: number;
  cylinderUnitPrice: number;
  plateFee: number;
  updatedAt: Date;
};

export type StoredLine = {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  productGroup: ProductGroup;
  printType: PrintType;
  route: Route | null;
  quantity: number;
  quantityMicros: number;
  unitPrice: number | null;
  deliveryDate: string | null;
  designFileKey: string | null;
  specJson: string;
  bomVersion: number | null;
};

function viewLine(
  line: StoredLine,
  products: Map<string, string>,
  production: LineProduction,
  deliveredMicros: number,
  productFullNames?: ReadonlyMap<string, string | null>,
  productNames?: ReadonlyMap<string, string>,
): OrderLineView {
  const ordered = microsToQuantity(line.quantityMicros);
  const ledger = lineLedger(
    ordered,
    {
      received: [],
      produced: [microsToQuantity(production.producedMicros)],
      delivered: [microsToQuantity(deliveredMicros)],
    },
    production.openWorkOrders,
  );
  const settledMicros = settledQuantityMicros(
    line.quantityMicros,
    production.producedMicros,
    production.openWorkOrders,
  );
  const lineAmount =
    line.unitPrice === null
      ? 0
      : lineGoodsFromMicros(settledMicros, line.unitPrice);
  const liveName = productNames?.get(line.productId)?.trim() ?? "";
  return {
    id: line.id,
    productId: line.productId,
    productCode: products.get(line.productId) ?? "",
    productName: liveName === "" ? line.productName : liveName,
    productFullName: productFullNames?.get(line.productId) ?? null,
    productGroup: line.productGroup,
    printType: line.printType,
    route: line.route,
    quantity: ordered,
    quantityMicros: line.quantityMicros,
    unitPrice: line.unitPrice,
    lineAmount,
    deliveryDate: line.deliveryDate,
    designFileKey: line.designFileKey,
    bomVersion: line.bomVersion,
    ledger,
    lineFull: isLineFull(ledger),
  };
}

export function buildOrderView(
  order: StoredOrder,
  customer: {
    id: string;
    code: string;
    name: string;
    fullName?: string | null;
    taxCode: string | null;
    contactPhone: string | null;
    shippingAddress: string | null;
  },
  salesperson: string | null,
  lines: StoredLine[],
  products: Map<string, string>,
  options: {
    quotationCode?: string | null;
    orderPaid?: number;
    hasPendingPlateFee?: boolean;
    production?: ReadonlyMap<string, LineProduction>;
    delivered?: ReadonlyMap<string, number>;
    toolCharges?: readonly ToolChargeView[];
    productFullNames?: ReadonlyMap<string, string | null>;
    productNames?: ReadonlyMap<string, string>;
  } = {},
): OrderView {
  const tool = {
    cylinderQuantity: order.cylinderQuantity,
    cylinderUnitPrice: order.cylinderUnitPrice,
    plateFee: order.plateFee,
  };
  const toolAmount = toolTotal(tool);
  const routed = lines.map((line) => ({
    productGroup: line.productGroup,
    printType: line.printType,
    route: line.route,
  }));
  const productionOf = (lineId: string): LineProduction =>
    options.production?.get(lineId) ?? { producedMicros: 0, openWorkOrders: 0 };
  const deliveredOf = (lineId: string): number =>
    options.delivered?.get(lineId) ?? 0;
  const priced = lines.filter(
    (line): line is StoredLine & { unitPrice: number } =>
      line.unitPrice !== null,
  );
  const bookedGoods = linesGoodsTotal(
    priced.map((line) => ({
      quantity: microsToQuantity(line.quantityMicros),
      quantityMicros: line.quantityMicros,
      unitPrice: line.unitPrice,
    })),
  );
  const settledLines = priced.map((line) => {
    const production = productionOf(line.id);
    const quantityMicros = settledQuantityMicros(
      line.quantityMicros,
      production.producedMicros,
      production.openWorkOrders,
    );
    return {
      quantity: microsToQuantity(quantityMicros),
      quantityMicros,
      unitPrice: line.unitPrice,
    };
  });
  const goods = linesGoodsTotal(settledLines);
  const toolCharges = [...(options.toolCharges ?? [])];
  const toolChargeAmount = approvedChargeBase(toolCharges);
  const baseTool = toolAmount + toolChargeAmount;
  const bookedTotal = orderTotal(bookedGoods, baseTool);
  const settlement = settlementTotal(settledLines, baseTool);
  const views: OrderLineView[] = lines.map((line) =>
    viewLine(
      line,
      products,
      productionOf(line.id),
      deliveredOf(line.id),
      options.productFullNames,
      options.productNames,
    ),
  );
  const amountToCollect = settlement;
  const orderPaid = options.orderPaid ?? 0;
  const receivable =
    order.state === "sale" ? Math.max(0, amountToCollect - orderPaid) : 0;
  const refundDue =
    order.state === "sale" ? Math.max(0, orderPaid - amountToCollect) : 0;
  const allFull = views.length > 0 && views.every((line) => line.lineFull);
  const group = orderProductGroup(routed);
  const printType = orderPrintType(routed);
  const route =
    group === "laminated_pouch" && lines.length > 0 && isSingleRoute(routed)
      ? (lines[0]?.route ?? null)
      : null;

  return {
    id: order.id,
    code: order.code,
    quotationId: order.quotationId,
    quotationCode: options.quotationCode ?? null,
    customer: { ...customer, fullName: customer.fullName ?? null },
    salesperson,
    brand: order.brand,
    paymentMode: order.paymentMode,
    vatRate: order.vatRate,
    productGroup: group,
    printType,
    route,
    orderType: order.orderType,
    designFileKey: order.designFileKey,
    state: order.state,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    hasLiveChildren: order.liveChildren.length > 0,
    invoiced: order.invoiced,
    invoiceNumber: order.invoiceNumber,
    note: order.note,
    hasPendingPlateFee: options.hasPendingPlateFee ?? false,
    tool,
    lines: views,
    goods,
    toolAmount,
    toolCharges,
    toolChargeAmount,
    orderTotal: bookedTotal,
    settlementTotal: settlement,
    amountToCollect,
    orderPaid,
    orderReceivable: receivable,
    refundDue,
    requiredDeposit: requiredDeposit(printType, goods, toolAmount),
    missingPrice: lines.some((line) => line.unitPrice === null),
    singleRoute: lines.length === 0 || isSingleRoute(routed),
    needsBrand: needsBrand(routed),
    printed: isPrinted(routed),
    full: allFull,
    completed: isCompleted(allFull, receivable),
  };
}
