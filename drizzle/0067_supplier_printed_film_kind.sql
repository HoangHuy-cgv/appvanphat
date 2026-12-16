PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE `__print_tool_keep` AS SELECT * FROM `print_tool`;
--> statement-breakpoint
DROP TABLE `print_tool`;
--> statement-breakpoint
CREATE TABLE `__partner_new` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text,
	`full_name` text,
	`tax_code` text,
	`contact_name` text,
	`contact_phone` text,
	`shipping_address` text,
	`is_customer` integer NOT NULL,
	`payment_mode` text NOT NULL,
	`salesperson_id` text,
	`is_supplier` integer NOT NULL,
	`supplier_kind` text,
	`brands_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "partner_has_role" CHECK("is_customer" = 1 or "is_supplier" = 1),
	CONSTRAINT "partner_payment_mode" CHECK("payment_mode" is not null),
	CONSTRAINT "partner_payment_mode_allowed" CHECK("payment_mode" in ('prepaid', 'postpaid', 'credit')),
	CONSTRAINT "partner_salesperson_needs_customer" CHECK("is_customer" = 1 or "salesperson_id" is null),
	CONSTRAINT "partner_supplier_kind" CHECK(("is_supplier" = 1) = ("supplier_kind" is not null)),
	CONSTRAINT "partner_kind_allowed" CHECK("supplier_kind" in ('printed_film', 'material', 'silk')),
	CONSTRAINT "partner_silk_credit" CHECK("supplier_kind" <> 'silk' or "payment_mode" = 'credit'),
	CONSTRAINT "partner_shipping_customer_only" CHECK("is_customer" = 1 or "shipping_address" is null),
	CONSTRAINT "partner_status_allowed" CHECK("status" in ('active', 'inactive'))
);
--> statement-breakpoint
INSERT INTO `__partner_new`("id", "code", "name", "name_key", "full_name", "tax_code", "contact_name", "contact_phone", "shipping_address", "is_customer", "payment_mode", "salesperson_id", "is_supplier", "supplier_kind", "brands_json", "status", "created_at", "updated_at") SELECT "id", "code", "name", "name_key", "full_name", "tax_code", "contact_name", "contact_phone", "shipping_address", "is_customer", "payment_mode", "salesperson_id", "is_supplier", "supplier_kind", "brands_json", "status", "created_at", "updated_at" FROM `partner`;
--> statement-breakpoint
DROP TABLE `partner`;
--> statement-breakpoint
ALTER TABLE `__partner_new` RENAME TO `partner`;
--> statement-breakpoint
CREATE UNIQUE INDEX `partner_code_unique` ON `partner` (`code`);
--> statement-breakpoint
CREATE INDEX `partner_status_code` ON `partner` (`status`, `code`);
--> statement-breakpoint
CREATE UNIQUE INDEX `partner_name_key_unique` ON `partner` (`name_key`);
--> statement-breakpoint
CREATE TABLE `__print_tool_new` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`partner_id` text,
	`product` text NOT NULL,
	`location` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "print_tool_product" CHECK(length("product") between 1 and 200),
	CONSTRAINT "print_tool_location_allowed" CHECK("location" in ('vanphat', 'trang_tin', 'kien_tam', 'tue_nhi'))
);
--> statement-breakpoint
INSERT INTO `__print_tool_new`("id", "code", "partner_id", "product", "location", "created_at", "updated_at") SELECT "id", "code", "partner_id", "product", "location", "created_at", "updated_at" FROM `__print_tool_keep`;
--> statement-breakpoint
DROP TABLE `__print_tool_keep`;
--> statement-breakpoint
ALTER TABLE `__print_tool_new` RENAME TO `print_tool`;
--> statement-breakpoint
CREATE UNIQUE INDEX `print_tool_code_unique` ON `print_tool` (`code`);
--> statement-breakpoint
CREATE INDEX `print_tool_partner` ON `print_tool` (`partner_id`);
--> statement-breakpoint
UPDATE `partner` SET `supplier_kind` = 'printed_film' WHERE `is_supplier` = 1 AND `supplier_kind` = 'material' AND `name` IN ('TRANG TÍN', 'KIẾN TÂM', 'TUỆ NHI', 'BÁCH SINH');
