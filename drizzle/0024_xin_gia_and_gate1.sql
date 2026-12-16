ALTER TABLE `partner` ADD COLUMN `brands_json` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE `product` ADD COLUMN `customer_id` text;
--> statement-breakpoint
ALTER TABLE `product` ADD COLUMN `pending_plate_fee` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE INDEX `product_customer` ON `product` (`customer_id`);
--> statement-breakpoint
ALTER TABLE `sales_order` ADD COLUMN `quotation_id` text;
--> statement-breakpoint
ALTER TABLE `sales_order` ADD COLUMN `invoiced` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `sales_order` ADD COLUMN `note` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_order_quotation_unique` ON `sales_order` (`quotation_id`) WHERE `quotation_id` IS NOT NULL;
--> statement-breakpoint
ALTER TABLE `sales_order_line` ADD COLUMN `quantity_micros` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `sales_order_line` SET `quantity_micros` = CAST(ROUND(`quantity` * 1000000) AS INTEGER) WHERE `quantity_micros` = 0;
--> statement-breakpoint
CREATE TABLE `quotation` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`customer_id` text NOT NULL,
	`brand` text,
	`product_group` text NOT NULL,
	`print_type` text NOT NULL,
	`has_cylinder` integer,
	`color_count` integer,
	`cylinder_quantity` integer DEFAULT 0 NOT NULL,
	`cylinder_unit_price` integer DEFAULT 0 NOT NULL,
	`plate_fee` integer DEFAULT 0 NOT NULL,
	`design_file_key` text,
	`note` text,
	`state` text DEFAULT 'pending_price' NOT NULL,
	`rejection_reason` text,
	`priced_by` text,
	`priced_at` integer,
	`expires_at` integer,
	`converted_order_id` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "quotation_group_allowed" CHECK("quotation"."product_group" in ('laminated_pouch', 'laminated_roll', 'single_film_pouch', 'tui_ngcs')),
	CONSTRAINT "quotation_print_allowed" CHECK("quotation"."print_type" in ('no_print', 'silk_screen', 'rotogravure', 'offset')),
	CONSTRAINT "quotation_state_allowed" CHECK("quotation"."state" in ('pending_price', 'priced', 'converted', 'rejected', 'expired', 'cancel')),
	CONSTRAINT "quotation_tool_amounts" CHECK("quotation"."cylinder_quantity" >= 0 and "quotation"."cylinder_unit_price" >= 0 and "quotation"."plate_fee" >= 0),
	CONSTRAINT "quotation_color_count" CHECK("quotation"."color_count" is null or "quotation"."color_count" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quotation_code_unique` ON `quotation` (`code`);
--> statement-breakpoint
CREATE INDEX `quotation_customer_state` ON `quotation` (`customer_id`,`state`);
--> statement-breakpoint
CREATE TABLE `quotation_line` (
	`id` text PRIMARY KEY NOT NULL,
	`quotation_id` text NOT NULL REFERENCES `quotation`(`id`),
	`product_id` text,
	`product_name` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`moq_micros` integer,
	`unit_price` integer,
	`spec_json` text NOT NULL,
	`converted_product_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "quotation_line_quantity_positive" CHECK("quotation_line"."quantity_micros" > 0),
	CONSTRAINT "quotation_line_moq_positive" CHECK("quotation_line"."moq_micros" is null or "quotation_line"."moq_micros" > 0),
	CONSTRAINT "quotation_line_price_positive" CHECK("quotation_line"."unit_price" is null or "quotation_line"."unit_price" > 0)
);
--> statement-breakpoint
CREATE INDEX `quotation_line_quotation` ON `quotation_line` (`quotation_id`);
--> statement-breakpoint
CREATE TABLE `cash_voucher` (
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
	CONSTRAINT "cash_voucher_kind_allowed" CHECK("cash_voucher"."kind" in ('receive', 'pay')),
	CONSTRAINT "cash_voucher_category_allowed" CHECK("cash_voucher"."category" in ('customer_receipt', 'customer_refund', 'supplier_payment', 'operations', 'salary', 'logistics', 'scrap_sale', 'other')),
	CONSTRAINT "cash_voucher_account_allowed" CHECK("cash_voucher"."account" in ('cash', 'sacom', 'acb', 'vietcom')),
	CONSTRAINT "cash_voucher_unit_allowed" CHECK("cash_voucher"."unit" in ('van_phat', 'blowing_machine')),
	CONSTRAINT "cash_voucher_amount_positive" CHECK("cash_voucher"."amount" > 0),
	CONSTRAINT "cash_voucher_state_allowed" CHECK("cash_voucher"."state" in ('draft', 'posted', 'cancel')),
	CONSTRAINT "cash_voucher_salary_employee" CHECK("cash_voucher"."category" <> 'salary' or ("cash_voucher"."employee_id" is not null and "cash_voucher"."partner_id" is null)),
	CONSTRAINT "cash_voucher_partner_required" CHECK("cash_voucher"."category" not in ('customer_receipt', 'customer_refund', 'supplier_payment') or "cash_voucher"."partner_id" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cash_voucher_code_unique` ON `cash_voucher` (`code`);
--> statement-breakpoint
CREATE INDEX `cash_voucher_partner_state` ON `cash_voucher` (`partner_id`,`state`);
--> statement-breakpoint
CREATE INDEX `cash_voucher_unit_created` ON `cash_voucher` (`unit`,`created_at`);
--> statement-breakpoint
CREATE TABLE `cash_voucher_line` (
	`id` text PRIMARY KEY NOT NULL,
	`cash_voucher_id` text NOT NULL REFERENCES `cash_voucher`(`id`),
	`reference_type` text NOT NULL,
	`reference_id` text NOT NULL,
	`allocated_amount` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "cash_voucher_line_ref_allowed" CHECK("cash_voucher_line"."reference_type" in ('sales_order', 'purchase_order', 'receipt', 'print_job', 'cash_voucher')),
	CONSTRAINT "cash_voucher_line_amount_positive" CHECK("cash_voucher_line"."allocated_amount" > 0)
);
--> statement-breakpoint
CREATE INDEX `cash_voucher_line_voucher` ON `cash_voucher_line` (`cash_voucher_id`);
--> statement-breakpoint
CREATE INDEX `cash_voucher_line_ref` ON `cash_voucher_line` (`reference_type`,`reference_id`);
