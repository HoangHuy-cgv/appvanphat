import type { Role } from "./roles.ts";

export const ACTION_MATRIX = {
  create_or_edit_quotation: {
    allow: ["director", "accountant", "sales"],
    scoped: [{ role: "sales", note: "own customer book" }],
  },
  price_or_reject_quotation: {
    allow: ["director", "workshop_manager"],
    scoped: [],
  },
  decline_or_cancel_quotation: {
    allow: ["director", "accountant", "sales"],
    scoped: [{ role: "sales", note: "own customer book" }],
  },
  convert_quotation: {
    allow: ["director", "accountant", "sales"],
    scoped: [{ role: "sales", note: "own customer book" }],
  },
  create_or_edit_draft: {
    allow: ["director", "accountant", "sales"],
    scoped: [
      { role: "sales", note: "own customer book; tui_ngcs >= selling_price" },
    ],
  },
  confirm_sales_order: {
    allow: ["director", "accountant", "sales"],
    scoped: [{ role: "sales", note: "own customer book" }],
  },
  create_tool_charge: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  approve_tool_charge: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  create_or_edit_partner_customer_role: {
    allow: ["director", "accountant", "sales"],
    scoped: [{ role: "sales", note: "own customer book" }],
  },
  create_or_edit_partner_supplier_role_or_material: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  deactivate_partner: {
    allow: ["director"],
    scoped: [],
  },
  create_or_edit_product_spec_or_bom: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  set_product_selling_price: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  deactivate_product: {
    allow: ["director"],
    scoped: [],
  },
  deactivate_material: {
    allow: ["director"],
    scoped: [],
  },
  attach_or_replace_design_file: {
    allow: ["director", "accountant", "sales"],
    scoped: [{ role: "sales", note: "own customer book" }],
  },
  update_items_on_confirmed_order: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  set_customer_to_postpaid: {
    allow: ["director"],
    scoped: [],
  },
  record_money_in_voucher: {
    allow: ["director", "accountant"],
    scoped: [{ role: "sales", note: "draft only" }],
  },
  submit_money_in_voucher: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  cancel_draft_voucher: {
    allow: ["director", "accountant"],
    scoped: [{ role: "sales", note: "own draft PT on own order" }],
  },
  unlink_voucher_allocation: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  record_supplier_payment: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  approve_payment_voucher: {
    allow: ["director"],
    scoped: [],
  },
  record_scrap_sale: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  record_stock_adjustment: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  select_route: {
    allow: ["director", "workshop_manager"],
    scoped: [],
  },
  create_order_driven_purchase_order: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  create_stock_driven_purchase_order: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  draft_receipt: {
    allow: ["director", "warehouse", "accountant"],
    scoped: [],
  },
  post_receipt: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  draft_supplier_return: {
    allow: ["director", "warehouse", "accountant"],
    scoped: [],
  },
  post_supplier_return: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  dispatch_to_silk_shop: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  draft_print_return: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  post_print_return: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  create_work_order: {
    allow: ["director", "workshop_manager"],
    scoped: [],
  },
  mark_card_priority: {
    allow: ["director", "workshop_manager"],
    scoped: [],
  },
  complete_card_held_by_someone_else: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  complete_work_stage: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  pause_work_order: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  claim_work_stage: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  report_work_step: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  correct_step_report: {
    allow: ["director", "workshop_manager"],
    scoped: [],
  },
  draft_delivery_note_with_one_photo: {
    allow: ["director", "accountant", "warehouse"],
    scoped: [],
  },
  confirm_delivery: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  cancel_draft_delivery: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  cancel_draft_order: {
    allow: ["director", "accountant", "sales"],
    scoped: [{ role: "sales", note: "own draft DH" }],
  },
  cancel_draft_work_order: {
    allow: ["director", "workshop_manager"],
    scoped: [],
  },
  cancel_confirmed_order: {
    allow: ["director"],
    scoped: [],
  },
  approve_cash_refund: {
    allow: ["director"],
    scoped: [],
  },
  create_cash_refund: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  record_payment_voucher: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  record_film_purchase: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  record_cash_transfer: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  set_opening_balance: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  see_every_draft_and_order: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  see_own_drafts_and_orders: {
    allow: ["director", "workshop_manager", "accountant", "sales"],
    scoped: [],
  },
  see_operational_order_fields: {
    allow: ["director", "workshop_manager", "accountant", "sales", "warehouse"],
    scoped: [],
  },
  see_customer_prices: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [{ role: "sales", note: "own" }],
  },
  see_supplier_prices_and_payables: {
    allow: ["director", "accountant"],
    scoped: [],
  },
  see_every_draft_price: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  see_own_draft_price_after_unit_price_is_on_line: {
    allow: ["director", "workshop_manager", "accountant", "sales"],
    scoped: [],
  },
  unlock_locked_account: {
    allow: ["director"],
    scoped: [],
  },
  create_employee: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  change_employee_role: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  deactivate_employee: {
    allow: ["director", "workshop_manager", "accountant"],
    scoped: [],
  },
  reset_employee_password: {
    allow: ["director"],
    scoped: [],
  },
} as const;

export type ActionCode = keyof typeof ACTION_MATRIX;

export function can(
  role: Role,
  action: ActionCode,
): "allow" | "deny" | "scoped" {
  const row = ACTION_MATRIX[action];
  const granted = row.allow as readonly Role[];
  if (granted.includes(role)) return "allow";
  const scoped: readonly { role: Role; note: string }[] = row.scoped;
  if (scoped.some((entry) => entry.role === role)) return "scoped";
  return "deny";
}
