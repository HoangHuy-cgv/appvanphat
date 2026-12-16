import { labelFor, labelMap } from "../../../labels/index.ts";
import type {
  PaymentMode,
  PrintType,
  ProductGroup,
  Route,
  SalesErrorCode,
} from "../model/order.ts";
import type { QuotationErrorCode, QuotationState } from "../model/quotation.ts";
import type { ToolChargeState } from "../model/tool-charge.ts";
import type { FinancialAccount } from "../../cash/public.ts";

export const QUOTATION_STATE_LABEL: Record<QuotationState, string> =
  labelMap("quotation_state");

export const GROUP_LABEL: Record<ProductGroup, string> =
  labelMap("product_group");

export const GROUP_UNIT: Record<ProductGroup, string> =
  labelMap("product_group_unit");

export const ROUTE_LABEL: Record<Route, string> = labelMap("route");

export const PRINT_TYPE_LABEL: Record<PrintType, string> =
  labelMap("print_type");

export const PAYMENT_LABEL: Record<PaymentMode, string> =
  labelMap("payment_mode");

export const ACCOUNT_LABEL = labelMap("account") satisfies Record<
  FinancialAccount,
  string
>;

export const ORDER_TYPE_LABEL = labelMap("order_type");

export const TOOL_CHARGE_STATE_LABEL: Record<ToolChargeState, string> =
  labelMap("tool_charge_state");

export const SALES_ERROR_LABEL: Record<
  | SalesErrorCode
  | QuotationErrorCode
  | "unknown_intent"
  | "no_permission"
  | "allocation_exceeds_amount"
  | "invalid_voucher_amount"
  | "missing_reason"
  | "settled_month_locked"
  | "offline"
  | "concurrent_edit",
  string
> = {
  quotation_not_found: labelFor("error", "quotation_not_found"),
  invalid_quotation_state: labelFor("error", "invalid_quotation_state"),
  quotation_not_convertible: labelFor("error", "quotation_not_convertible"),
  invalid_moq: labelFor("error", "invalid_moq"),
  below_moq: labelFor("error", "below_moq"),
  duplicate_name: labelFor("error", "duplicate_name"),
  invalid_color_count: labelFor("error", "invalid_color_count"),
  invalid_spec: labelFor("error", "invalid_spec"),
  invalid_customer: labelFor("error", "invalid_customer"),
  invalid_customer_product: labelFor("error", "invalid_customer_product"),
  invalid_quantity: labelFor("error", "invalid_quantity"),
  invalid_unit_price: labelFor("error", "invalid_unit_price"),
  invalid_route: labelFor("error", "invalid_route"),
  product_not_found: labelFor("error", "product_not_found"),
  product_not_saleable: labelFor("error", "product_not_saleable"),
  line_missing_price: labelFor("error", "line_missing_price"),
  missing_brand: labelFor("error", "missing_brand"),
  mixed_product_group: labelFor("error", "mixed_product_group"),
  mixed_print_type: labelFor("error", "mixed_print_type"),
  mixed_spec: labelFor("error", "mixed_spec"),
  missing_route: labelFor("error", "missing_route"),
  missing_design_file: labelFor("error", "missing_design_file"),
  design_file_too_large: labelFor("error", "design_file_too_large"),
  invalid_design_file: labelFor("error", "invalid_design_file"),
  missing_reason: labelFor("error", "missing_reason"),
  amount_below_paid: labelFor("error", "amount_below_paid"),
  print_tool_unpaid: labelFor("error", "print_tool_unpaid"),
  gate1_prepaid_unpaid: labelFor("error", "gate1_prepaid_unpaid"),
  gate2_receivable_unpaid: labelFor("error", "gate2_receivable_unpaid"),
  delivery_unpaid: labelFor("error", "delivery_unpaid"),
  live_children: labelFor("error", "live_children"),
  line_locked_by_child: labelFor("error", "line_locked_by_child"),
  price_locked_after_sale: labelFor("error", "price_locked_after_sale"),
  invalid_order_type: labelFor("error", "invalid_order_type"),
  invalid_tool_charge: labelFor("error", "invalid_tool_charge"),
  self_approval: labelFor("error", "self_approval"),
  invalid_tool_charge_state: labelFor("error", "invalid_tool_charge_state"),
  tool_charge_not_found: labelFor("error", "tool_charge_not_found"),
  settled_month_locked: labelFor("error", "settled_month_locked"),
  empty_order: labelFor("error", "empty_order"),
  order_not_found: labelFor("error", "order_not_found"),
  line_not_found: labelFor("error", "line_not_found"),
  voucher_not_found: labelFor("error", "voucher_not_found"),
  invalid_order_state: labelFor("error", "invalid_order_state"),
  photo_required: labelFor("error", "photo_required"),
  silk_job_pending: labelFor("error", "silk_job_pending"),
  invalid_voucher_state: labelFor("error", "invalid_voucher_state"),
  missing_proof_photo: labelFor("error", "missing_proof_photo"),
  allocation_exceeds_amount: labelFor("error", "allocation_exceeds_amount"),
  invalid_voucher_amount: labelFor("error", "invalid_voucher_amount"),
  unknown_intent: labelFor("error", "unknown_intent"),
  no_permission: labelFor("error", "no_permission"),
  offline: labelFor("error", "offline"),
  concurrent_edit: labelFor("refusal", "concurrent_edit"),
};

export const CHILD_LABEL: Record<string, string> = {
  delivery: labelFor("entity", "delivery"),
  print_job_line: labelFor("entity", "print_job_line"),
  work_order: labelFor("entity", "work_order"),
  purchase_order: labelFor("entity", "purchase_order"),
  receipt: labelFor("entity", "receipt"),
};
