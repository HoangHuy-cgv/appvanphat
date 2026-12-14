/**
 * Wire types for the partner-level debt reconciliation statement
 * (Biên bản đối chiếu công nợ). Self-contained on purpose: pure domain
 * model/ cannot import other modules' barrels, so the service maps
 * `OrderView` / `CatalogPartner` into these shapes.
 */

/** One posted money movement allocated to a statement order. */
export type StatementInstallment = {
  orderId: string;
  voucherId: string;
  code: string;
  postedAt: string | null;
  date: string;
  kind: "receipt" | "refund";
  amount: number;
};

/** One settled product line on a statement order. */
export type StatementOrderLine = {
  name: string;
  productGroup: string;
  quantity: number;
  unitPrice: number;
  amount: number;
};

/** One approved tool charge row on a statement order. */
export type StatementToolRow = {
  name: string;
  amount: number;
};

/** One open order section of the partner statement. */
export type StatementOrder = {
  id: string;
  code: string;
  createdAt: string;
  invoiceNumber: string | null;
  invoiced: boolean;
  lines: StatementOrderLine[];
  toolRows: StatementToolRow[];
  subtotal: number;
  vat: number;
  settlementTotal: number;
  paid: number;
  receivable: number;
  refundDue: number;
  installments: StatementInstallment[];
};

/** Partner-level debt reconciliation statement (Biên bản đối chiếu công nợ). */
export type PartnerStatement = {
  partner: {
    id: string;
    code: string;
    name: string;
    fullName: string | null;
    taxCode: string | null;
    contactPhone: string | null;
    shippingAddress: string | null;
  };
  statementDate: string;
  orders: StatementOrder[];
  totalBilled: number;
  totalPaid: number;
  receivable: number;
  unallocatedTotal: number;
  unallocatedCount: number;
  refundDueTotal: number;
};
