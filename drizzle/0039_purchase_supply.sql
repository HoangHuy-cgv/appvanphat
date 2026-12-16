CREATE TABLE `purchase_order` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`origin` text NOT NULL,
	`sales_order_id` text,
	`supplier_id` text NOT NULL,
	`unit` text DEFAULT 'van_phat' NOT NULL,
	`vat_rate` integer DEFAULT 8 NOT NULL,
	`invoiced` integer DEFAULT 0 NOT NULL,
	`note` text,
	`closed_at` integer,
	`cancelled_at` integer,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "purchase_order_origin_allowed" CHECK("origin" in ('order', 'stock')),
	CONSTRAINT "purchase_order_origin_link" CHECK(("origin" = 'order') = ("sales_order_id" is not null)),
	CONSTRAINT "purchase_order_unit_allowed" CHECK("unit" in ('van_phat', 'blowing_machine')),
	CONSTRAINT "purchase_order_vat_rate" CHECK("vat_rate" = 8),
	CONSTRAINT "purchase_order_closed_or_cancelled" CHECK("closed_at" is null or "cancelled_at" is null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_order_code_unique` ON `purchase_order` (`code`);
--> statement-breakpoint
CREATE INDEX `purchase_order_sales_order` ON `purchase_order` (`sales_order_id`);
--> statement-breakpoint
CREATE TABLE `purchase_order_line` (
	`id` text PRIMARY KEY NOT NULL,
	`purchase_order_id` text NOT NULL REFERENCES `purchase_order`(`id`),
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`material_id` text,
	`product_id` text,
	`sales_order_line_id` text,
	`name` text NOT NULL,
	`full_name` text,
	`unit` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`unit_price` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "purchase_order_line_kind_allowed" CHECK("kind" in ('printed_film', 'plain_film', 'pouch', 'accessory')),
	CONSTRAINT "purchase_order_line_item" CHECK(("kind" = 'printed_film' and "material_id" is not null and "product_id" is not null) or ("kind" = 'pouch' and "material_id" is null and "product_id" is not null) or ("kind" in ('plain_film', 'accessory') and "material_id" is not null and "product_id" is null)),
	CONSTRAINT "purchase_order_line_unit_allowed" CHECK("unit" in ('meter', 'kg', 'piece', 'roll')),
	CONSTRAINT "purchase_order_line_quantity_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "purchase_order_line_price" CHECK("unit_price" >= 0)
);
--> statement-breakpoint
CREATE INDEX `purchase_order_line_order` ON `purchase_order_line` (`purchase_order_id`);
--> statement-breakpoint
CREATE TABLE `receipt` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`purchase_order_id` text NOT NULL REFERENCES `purchase_order`(`id`),
	`state` text DEFAULT 'receipt_draft' NOT NULL,
	`is_return` integer DEFAULT 0 NOT NULL,
	`return_against` text REFERENCES `receipt`(`id`),
	`return_reason` text,
	`proof_photo_key` text,
	`note` text,
	`created_by` text NOT NULL,
	`posted_by` text,
	`posted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "receipt_state_allowed" CHECK("state" in ('receipt_draft', 'receipt_done', 'cancel')),
	CONSTRAINT "receipt_return_fields" CHECK(("is_return" = 1) = ("return_against" is not null and "return_reason" is not null and "proof_photo_key" is not null)),
	CONSTRAINT "receipt_return_reason_allowed" CHECK("return_reason" is null or "return_reason" in ('wrong_spec', 'damaged', 'print_error')),
	CONSTRAINT "receipt_posted_fields" CHECK(("state" = 'receipt_done') = ("posted_at" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `receipt_code_unique` ON `receipt` (`code`);
--> statement-breakpoint
CREATE INDEX `receipt_purchase_order` ON `receipt` (`purchase_order_id`);
--> statement-breakpoint
CREATE TABLE `receipt_line` (
	`id` text PRIMARY KEY NOT NULL,
	`receipt_id` text NOT NULL REFERENCES `receipt`(`id`),
	`purchase_order_line_id` text NOT NULL REFERENCES `purchase_order_line`(`id`),
	`quantity_micros` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "receipt_line_quantity_positive" CHECK("quantity_micros" > 0)
);
--> statement-breakpoint
CREATE INDEX `receipt_line_receipt` ON `receipt_line` (`receipt_id`);
--> statement-breakpoint
CREATE TABLE `print_job` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`supplier_id` text NOT NULL,
	`state` text DEFAULT 'job_draft' NOT NULL,
	`invoiced` integer DEFAULT 0 NOT NULL,
	`note` text,
	`sent_at` integer,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "print_job_state_allowed" CHECK("state" in ('job_draft', 'sent', 'partial', 'closed', 'cancel'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `print_job_code_unique` ON `print_job` (`code`);
--> statement-breakpoint
CREATE TABLE `print_job_line` (
	`id` text PRIMARY KEY NOT NULL,
	`print_job_id` text NOT NULL REFERENCES `print_job`(`id`),
	`position` integer NOT NULL,
	`sales_order_id` text NOT NULL,
	`sales_order_line_id` text NOT NULL,
	`product_id` text NOT NULL,
	`name` text NOT NULL,
	`unit` text NOT NULL,
	`sent_micros` integer NOT NULL,
	`returned_micros` integer DEFAULT 0 NOT NULL,
	`damaged_micros` integer DEFAULT 0 NOT NULL,
	`unit_price` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "print_job_line_unit_allowed" CHECK("unit" in ('piece', 'kg')),
	CONSTRAINT "print_job_line_sent_positive" CHECK("sent_micros" > 0),
	CONSTRAINT "print_job_line_returns" CHECK("returned_micros" >= 0 and "damaged_micros" >= 0 and "returned_micros" + "damaged_micros" <= "sent_micros"),
	CONSTRAINT "print_job_line_price" CHECK("unit_price" is null or "unit_price" >= 0)
);
--> statement-breakpoint
CREATE INDEX `print_job_line_job` ON `print_job_line` (`print_job_id`);
--> statement-breakpoint
CREATE INDEX `print_job_line_sales_order` ON `print_job_line` (`sales_order_id`);
--> statement-breakpoint
CREATE TABLE `stock_ledger_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`move` text NOT NULL,
	`material_id` text,
	`product_id` text,
	`unit` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`reference_type` text NOT NULL,
	`reference_id` text NOT NULL,
	`reference_line_id` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "stock_ledger_entry_move_allowed" CHECK("move" in ('receipt', 'production_in', 'issue', 'issue_return', 'scrap_in', 'delivery', 'supplier_return', 'adjustment', 'print_writeoff')),
	CONSTRAINT "stock_ledger_entry_item" CHECK("material_id" is not null or "product_id" is not null),
	CONSTRAINT "stock_ledger_entry_unit_allowed" CHECK("unit" in ('meter', 'kg', 'piece', 'roll')),
	CONSTRAINT "stock_ledger_entry_quantity_nonzero" CHECK("quantity_micros" <> 0),
	CONSTRAINT "stock_ledger_entry_reference_allowed" CHECK("reference_type" in ('receipt', 'print_job'))
);
--> statement-breakpoint
CREATE INDEX `stock_ledger_entry_item` ON `stock_ledger_entry` (`material_id`, `product_id`);
--> statement-breakpoint
CREATE TRIGGER `stock_ledger_entry_no_update` BEFORE UPDATE ON `stock_ledger_entry` BEGIN SELECT RAISE(ABORT, 'stock_ledger_entry is append only'); END;
--> statement-breakpoint
CREATE TRIGGER `stock_ledger_entry_no_delete` BEFORE DELETE ON `stock_ledger_entry` BEGIN SELECT RAISE(ABORT, 'stock_ledger_entry is append only'); END;
