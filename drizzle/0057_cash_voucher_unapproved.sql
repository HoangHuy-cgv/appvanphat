PRAGMA defer_foreign_keys=TRUE;
--> statement-breakpoint
CREATE TABLE `__new_cash_voucher` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`kind` text NOT NULL,
	`category` text NOT NULL,
	`partner_id` text,
	`employee_id` text,
	`account` text NOT NULL,
	`unit` text DEFAULT 'van_phat' NOT NULL,
	`amount` integer NOT NULL,
	`state` text DEFAULT 'draft' NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`posted_by` text,
	`posted_at` integer,
	`settlement_month` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "cash_voucher_kind_allowed" CHECK("kind" in ('receive', 'pay')),
	CONSTRAINT "cash_voucher_category_allowed" CHECK("category" in ('customer_receipt', 'film_sale_receipt', 'scrap_sale', 'advance_return', 'bank_interest', 'supplier_refund', 'other', 'supplier_payment', 'customer_refund', 'salary', 'staff_advance', 'raw_material_purchase', 'tools_purchase', 'machinery_purchase', 'tax_payment', 'social_insurance', 'operations', 'loan_interest', 'logistics', 'office_expense')),
	CONSTRAINT "cash_voucher_account_allowed" CHECK("account" in ('cash', 'sacom', 'acb', 'vietcom')),
	CONSTRAINT "cash_voucher_unit_allowed" CHECK("unit" in ('van_phat', 'blowing_machine')),
	CONSTRAINT "cash_voucher_amount_positive" CHECK("amount" > 0),
	CONSTRAINT "cash_voucher_state_allowed" CHECK("state" in ('draft', 'unapproved', 'posted', 'cancel')),
	CONSTRAINT "cash_voucher_salary_employee" CHECK("category" <> 'salary' or ("employee_id" is not null and "partner_id" is null)),
	CONSTRAINT "cash_voucher_partner_required" CHECK("category" not in ('customer_receipt', 'film_sale_receipt', 'customer_refund', 'supplier_payment', 'supplier_refund') or "partner_id" is not null)
);
--> statement-breakpoint
INSERT INTO `__new_cash_voucher`("id", "code", "kind", "category", "partner_id", "employee_id", "account", "unit", "amount", "state", "note", "created_by", "posted_by", "posted_at", "settlement_month", "created_at", "updated_at") SELECT "id", "code", "kind", "category", "partner_id", "employee_id", "account", "unit", "amount", "state", "note", "created_by", "posted_by", "posted_at", "settlement_month", "created_at", "updated_at" FROM `cash_voucher`;
--> statement-breakpoint
CREATE TABLE `__new_cash_voucher_line` (
	`id` text PRIMARY KEY NOT NULL,
	`cash_voucher_id` text NOT NULL REFERENCES `__new_cash_voucher`(`id`),
	`reference_type` text NOT NULL,
	`reference_id` text NOT NULL,
	`allocated_amount` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "cash_voucher_line_ref_allowed" CHECK("reference_type" in ('sales_order', 'purchase_order', 'receipt', 'print_job', 'cash_voucher', 'film_sale')),
	CONSTRAINT "cash_voucher_line_amount_positive" CHECK("allocated_amount" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_cash_voucher_line`("id", "cash_voucher_id", "reference_type", "reference_id", "allocated_amount", "created_at", "updated_at") SELECT "id", "cash_voucher_id", "reference_type", "reference_id", "allocated_amount", "created_at", "updated_at" FROM `cash_voucher_line`;
--> statement-breakpoint
CREATE TABLE `__new_scrap_sale` (
	`id` text PRIMARY KEY NOT NULL,
	`stock_adjustment_id` text NOT NULL REFERENCES `stock_adjustment`(`id`),
	`cash_voucher_id` text NOT NULL REFERENCES `__new_cash_voucher`(`id`),
	`material_id` text NOT NULL REFERENCES `material`(`id`),
	`warehouse` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`amount` integer NOT NULL,
	`state` text DEFAULT 'posted' NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`cancel_reason` text,
	`cancelled_by` text,
	`cancelled_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "scrap_sale_adjustment_unique" UNIQUE(`stock_adjustment_id`),
	CONSTRAINT "scrap_sale_voucher_unique" UNIQUE(`cash_voucher_id`),
	CONSTRAINT "scrap_sale_warehouse_allowed" CHECK(`warehouse` in ('van_phat', 'blowing_machine')),
	CONSTRAINT "scrap_sale_quantity_positive" CHECK(`quantity_micros` > 0),
	CONSTRAINT "scrap_sale_amount_positive" CHECK(`amount` > 0),
	CONSTRAINT "scrap_sale_state_allowed" CHECK(`state` in ('posted', 'cancel'))
);
--> statement-breakpoint
INSERT INTO `__new_scrap_sale`("id", "stock_adjustment_id", "cash_voucher_id", "material_id", "warehouse", "quantity_micros", "amount", "state", "note", "created_by", "cancel_reason", "cancelled_by", "cancelled_at", "created_at", "updated_at") SELECT "id", "stock_adjustment_id", "cash_voucher_id", "material_id", "warehouse", "quantity_micros", "amount", "state", "note", "created_by", "cancel_reason", "cancelled_by", "cancelled_at", "created_at", "updated_at" FROM `scrap_sale`;
--> statement-breakpoint
DROP TABLE `scrap_sale`;
--> statement-breakpoint
DROP TABLE `cash_voucher_line`;
--> statement-breakpoint
DROP TABLE `cash_voucher`;
--> statement-breakpoint
ALTER TABLE `__new_cash_voucher` RENAME TO `cash_voucher`;
--> statement-breakpoint
ALTER TABLE `__new_cash_voucher_line` RENAME TO `cash_voucher_line`;
--> statement-breakpoint
ALTER TABLE `__new_scrap_sale` RENAME TO `scrap_sale`;
--> statement-breakpoint
CREATE UNIQUE INDEX `cash_voucher_code_unique` ON `cash_voucher` (`code`);
--> statement-breakpoint
CREATE INDEX `cash_voucher_partner_state` ON `cash_voucher` (`partner_id`,`state`);
--> statement-breakpoint
CREATE INDEX `cash_voucher_unit_created` ON `cash_voucher` (`unit`,`created_at`);
--> statement-breakpoint
CREATE INDEX `cash_voucher_line_voucher` ON `cash_voucher_line` (`cash_voucher_id`);
--> statement-breakpoint
CREATE INDEX `cash_voucher_line_ref` ON `cash_voucher_line` (`reference_type`,`reference_id`);
--> statement-breakpoint
CREATE INDEX `scrap_sale_warehouse_created` ON `scrap_sale` (`warehouse`,`created_at`);
