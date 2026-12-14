import { describe, expect, it } from "vitest";

import { ACTION_MATRIX, can, type ActionCode } from "./permissions.ts";
import { canOpenScreen, ROLE_CODES, ROLE_RANK, SCREEN_CODES } from "./roles.ts";

const actions = Object.keys(ACTION_MATRIX) as ActionCode[];

describe("screens by role", () => {
  it("gives the warehouse no desktop screen", () => {
    const open = SCREEN_CODES.filter((screen) =>
      canOpenScreen("warehouse", screen),
    );
    expect(open).toEqual([]);
  });

  it("gives sales access to catalog, quotations, and sales only", () => {
    const open = SCREEN_CODES.filter((screen) =>
      canOpenScreen("sales", screen),
    );
    expect(open).toEqual(["catalog", "quotations", "sales"]);
  });

  it("orders quotations directly before sales in screen codes", () => {
    const quoteIdx = SCREEN_CODES.indexOf("quotations");
    const salesIdx = SCREEN_CODES.indexOf("sales");
    expect(quoteIdx).toBeGreaterThan(-1);
    expect(salesIdx).toBe(quoteIdx + 1);
  });

  it("opens the purchase screen to the Director and the accountant only, between sales and inventory", () => {
    const open = ROLE_CODES.filter((role) => canOpenScreen(role, "purchase"));
    expect(open.sort()).toEqual(["accountant", "director"]);
    expect(SCREEN_CODES.indexOf("purchase")).toBe(
      SCREEN_CODES.indexOf("sales") + 1,
    );
    expect(SCREEN_CODES.indexOf("inventory")).toBe(
      SCREEN_CODES.indexOf("purchase") + 1,
    );
  });

  it("opens the blowing screen to the Director and the accountant only", () => {
    const open = ROLE_CODES.filter((role) => canOpenScreen(role, "blowing"));
    expect(open).toEqual(["director", "accountant"]);
  });

  it("opens the production screen to the accountant who types step output and refuses warehouse and sales", () => {
    expect(canOpenScreen("accountant", "production")).toBe(true);
    expect(canOpenScreen("sales", "production")).toBe(false);
    expect(canOpenScreen("warehouse", "production")).toBe(false);
  });
});

describe("actions by role", () => {
  it("keeps sales out of the shop floor and the warehouse paperwork", () => {
    expect(can("sales", "draft_receipt")).toBe("deny");
    expect(can("sales", "draft_supplier_return")).toBe("deny");
    expect(can("sales", "dispatch_to_silk_shop")).toBe("deny");
    expect(can("sales", "draft_print_return")).toBe("deny");
    expect(can("sales", "report_work_step")).toBe("deny");
    expect(can("warehouse", "draft_receipt")).toBe("allow");
    expect(can("warehouse", "draft_delivery_note_with_one_photo")).toBe(
      "allow",
    );
  });

  it("lets the accountant draft a warehouse document as desktop backup", () => {
    expect(can("accountant", "draft_receipt")).toBe("allow");
    expect(can("accountant", "dispatch_to_silk_shop")).toBe("allow");
    expect(can("accountant", "draft_delivery_note_with_one_photo")).toBe(
      "allow",
    );
  });

  it("lets only the Director and the accountant cancel a draft delivery note", () => {
    expect(can("director", "cancel_draft_delivery")).toBe("allow");
    expect(can("accountant", "cancel_draft_delivery")).toBe("allow");
    for (const role of ["warehouse", "sales", "workshop_manager"] as const) {
      expect(can(role, "cancel_draft_delivery")).toBe("deny");
    }
  });

  it("lets only the Director reset an employee password and nobody else", () => {
    expect(can("director", "reset_employee_password")).toBe("allow");
    for (const role of [
      "accountant",
      "workshop_manager",
      "sales",
      "warehouse",
    ] as const) {
      expect(can(role, "reset_employee_password")).toBe("deny");
    }
  });

  it("lets only the Director approve a payment voucher and nobody else", () => {
    expect(can("director", "approve_payment_voucher")).toBe("allow");
    for (const role of [
      "accountant",
      "workshop_manager",
      "sales",
      "warehouse",
    ] as const) {
      expect(can(role, "approve_payment_voucher")).toBe("deny");
    }
  });

  it("lets the director, workshop manager, and accountant run Desktop production floor execution but not priority or correction", () => {
    expect(can("director", "report_work_step")).toBe("allow");
    expect(can("workshop_manager", "report_work_step")).toBe("allow");
    expect(can("accountant", "report_work_step")).toBe("allow");
    expect(can("accountant", "claim_work_stage")).toBe("allow");
    expect(can("accountant", "pause_work_order")).toBe("allow");
    expect(can("accountant", "complete_work_stage")).toBe("allow");
    expect(can("accountant", "complete_card_held_by_someone_else")).toBe(
      "allow",
    );
    expect(can("accountant", "correct_step_report")).toBe("deny");
    expect(can("accountant", "mark_card_priority")).toBe("deny");
    expect(can("accountant", "create_work_order")).toBe("deny");
    expect(can("warehouse", "report_work_step")).toBe("deny");
    expect(can("warehouse", "claim_work_stage")).toBe("deny");
    expect(can("warehouse", "complete_work_stage")).toBe("deny");
    expect(can("warehouse", "pause_work_order")).toBe("deny");
    expect(can("sales", "claim_work_stage")).toBe("deny");
    expect(can("sales", "complete_work_stage")).toBe("deny");
    expect(can("sales", "pause_work_order")).toBe("deny");
  });

  it("puts the warehouse role on the last rank rung", () => {
    const lowest = Math.max(...ROLE_CODES.map((role) => ROLE_RANK[role]));
    expect(ROLE_RANK.warehouse).toBe(lowest);
  });

  it("grants warehouse only operational and draft actions, never prices or approvals", () => {
    const allowed = actions.filter(
      (action) => can("warehouse", action) !== "deny",
    );
    expect(allowed.sort()).toEqual([
      "draft_delivery_note_with_one_photo",
      "draft_receipt",
      "draft_supplier_return",
      "see_operational_order_fields",
    ]);
  });

  it("never lets rank grant a doing action while granting the Director office backup authority", () => {
    expect(can("director", "draft_receipt")).toBe("allow");
    expect(can("director", "record_money_in_voucher")).toBe("allow");
    expect(can("workshop_manager", "draft_receipt")).toBe("deny");
    expect(can("workshop_manager", "dispatch_to_silk_shop")).toBe("deny");
    expect(can("workshop_manager", "record_money_in_voucher")).toBe("deny");
  });

  it("names posting on the Director and the accountant and enforces workshop_manager sales restrictions", () => {
    expect(can("accountant", "post_receipt")).toBe("allow");
    expect(can("workshop_manager", "post_receipt")).toBe("deny");
    expect(can("director", "post_receipt")).toBe("allow");
    expect(can("director", "submit_money_in_voucher")).toBe("allow");
    expect(can("director", "post_supplier_return")).toBe("allow");
    expect(can("director", "post_print_return")).toBe("allow");
    expect(can("director", "approve_cash_refund")).toBe("allow");
    expect(can("workshop_manager", "submit_money_in_voucher")).toBe("deny");

    expect(can("workshop_manager", "price_or_reject_quotation")).toBe("allow");
    expect(can("workshop_manager", "select_route")).toBe("allow");
    expect(can("workshop_manager", "cancel_draft_work_order")).toBe("allow");
    expect(can("workshop_manager", "create_or_edit_draft")).toBe("deny");
    expect(can("workshop_manager", "update_items_on_confirmed_order")).toBe(
      "deny",
    );
    expect(can("workshop_manager", "cancel_draft_order")).toBe("deny");
    expect(can("workshop_manager", "attach_or_replace_design_file")).toBe(
      "deny",
    );

    expect(can("warehouse", "dispatch_to_silk_shop")).toBe("deny");
    expect(can("warehouse", "draft_print_return")).toBe("deny");
    expect(can("sales", "draft_delivery_note_with_one_photo")).toBe("deny");
    expect(can("sales", "confirm_delivery")).toBe("deny");
    expect(can("accountant", "confirm_delivery")).toBe("allow");
    expect(can("warehouse", "confirm_delivery")).toBe("deny");
    expect(can("accountant", "mark_card_priority")).toBe("deny");
    expect(can("sales", "record_money_in_voucher")).toBe("scoped");
    expect(can("sales", "cancel_draft_voucher")).toBe("scoped");
    expect(can("director", "deactivate_product")).toBe("allow");
    expect(can("accountant", "deactivate_product")).toBe("deny");
  });
});
