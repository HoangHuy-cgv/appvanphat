CREATE TABLE `blowing_film_sale` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`buyer` text NOT NULL,
	`partner_id` text,
	`material_id` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`quantity_unit` text DEFAULT 'kg' NOT NULL,
	`unit` text DEFAULT 'blowing_machine' NOT NULL,
	`unit_price` integer NOT NULL,
	`subtotal` integer NOT NULL,
	`vat_rate` integer DEFAULT 8 NOT NULL,
	`vat_amount` integer NOT NULL,
	`total` integer NOT NULL,
	`state` text DEFAULT 'posted' NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "blowing_film_sale_buyer_allowed" CHECK("buyer" in ('van_phat', 'tue_nhi')),
	CONSTRAINT "blowing_film_sale_partner_shape" CHECK(("buyer" = 'van_phat' and "partner_id" is null) or ("buyer" = 'tue_nhi' and "partner_id" is not null)),
	CONSTRAINT "blowing_film_sale_quantity_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "blowing_film_sale_quantity_unit" CHECK("quantity_unit" = 'kg'),
	CONSTRAINT "blowing_film_sale_unit" CHECK("unit" = 'blowing_machine'),
	CONSTRAINT "blowing_film_sale_price_positive" CHECK("unit_price" > 0),
	CONSTRAINT "blowing_film_sale_subtotal_positive" CHECK("subtotal" > 0),
	CONSTRAINT "blowing_film_sale_subtotal_matches" CHECK("subtotal" = round("quantity_micros" * "unit_price" / 1000000.0)),
	CONSTRAINT "blowing_film_sale_vat_rate" CHECK("vat_rate" = 8),
	CONSTRAINT "blowing_film_sale_vat_matches" CHECK("vat_amount" = round("subtotal" * 8 / 100.0)),
	CONSTRAINT "blowing_film_sale_total_matches" CHECK("total" = "subtotal" + "vat_amount"),
	CONSTRAINT "blowing_film_sale_state_allowed" CHECK("state" in ('posted', 'cancel'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `blowing_film_sale_code_unique` ON `blowing_film_sale` (`code`);
--> statement-breakpoint
CREATE INDEX `blowing_film_sale_created` ON `blowing_film_sale` (`created_at`);
--> statement-breakpoint
CREATE INDEX `blowing_film_sale_material` ON `blowing_film_sale` (`material_id`);
--> statement-breakpoint
CREATE INDEX `blowing_film_sale_partner` ON `blowing_film_sale` (`partner_id`);
--> statement-breakpoint
CREATE TABLE `blowing_output` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`material_id` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`unit` text DEFAULT 'kg' NOT NULL,
	`warehouse` text DEFAULT 'blowing_machine' NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "blowing_output_quantity_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "blowing_output_unit" CHECK("unit" = 'kg'),
	CONSTRAINT "blowing_output_warehouse" CHECK("warehouse" = 'blowing_machine')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `blowing_output_code_unique` ON `blowing_output` (`code`);
--> statement-breakpoint
CREATE INDEX `blowing_output_created` ON `blowing_output` (`created_at`);
--> statement-breakpoint
CREATE INDEX `blowing_output_material` ON `blowing_output` (`material_id`);
--> statement-breakpoint
CREATE TABLE `stock_ledger_entry_new` (
	`id` text PRIMARY KEY NOT NULL,
	`move` text NOT NULL,
	`material_id` text,
	`product_id` text,
	`warehouse` text DEFAULT 'van_phat' NOT NULL,
	`unit` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`reference_type` text NOT NULL,
	`reference_id` text NOT NULL,
	`reference_line_id` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "stock_ledger_entry_move_allowed" CHECK("move" in ('receipt', 'production_in', 'issue', 'issue_return', 'scrap_in', 'delivery', 'supplier_return', 'adjustment', 'print_writeoff')),
	CONSTRAINT "stock_ledger_entry_item" CHECK("material_id" is not null or "product_id" is not null),
	CONSTRAINT "stock_ledger_entry_warehouse_allowed" CHECK("warehouse" in ('van_phat', 'blowing_machine')),
	CONSTRAINT "stock_ledger_entry_unit_allowed" CHECK("unit" in ('meter', 'kg', 'piece', 'roll')),
	CONSTRAINT "stock_ledger_entry_quantity_nonzero" CHECK("quantity_micros" <> 0),
	CONSTRAINT "stock_ledger_entry_reference_allowed" CHECK("reference_type" in ('receipt', 'print_job', 'adjustment', 'work_order', 'delivery', 'blowing_output'))
);
--> statement-breakpoint
INSERT INTO `stock_ledger_entry_new` (`id`, `move`, `material_id`, `product_id`, `warehouse`, `unit`, `quantity_micros`, `reference_type`, `reference_id`, `reference_line_id`, `created_by`, `created_at`)
SELECT `id`, `move`, `material_id`, `product_id`, `warehouse`, `unit`, `quantity_micros`, `reference_type`, `reference_id`, `reference_line_id`, `created_by`, `created_at`
FROM `stock_ledger_entry`;
--> statement-breakpoint
DROP TABLE `stock_ledger_entry`;
--> statement-breakpoint
ALTER TABLE `stock_ledger_entry_new` RENAME TO `stock_ledger_entry`;
--> statement-breakpoint
CREATE INDEX `stock_ledger_entry_item` ON `stock_ledger_entry` (`material_id`, `product_id`);
--> statement-breakpoint
CREATE INDEX `stock_ledger_entry_warehouse` ON `stock_ledger_entry` (`warehouse`, `material_id`, `product_id`);
--> statement-breakpoint
CREATE TRIGGER `stock_ledger_entry_no_update` BEFORE UPDATE ON `stock_ledger_entry` BEGIN SELECT RAISE(ABORT, 'stock_ledger_entry is append only'); END;
--> statement-breakpoint
CREATE TRIGGER `stock_ledger_entry_no_delete` BEFORE DELETE ON `stock_ledger_entry` BEGIN SELECT RAISE(ABORT, 'stock_ledger_entry is append only'); END;
--> statement-breakpoint
CREATE TRIGGER `blowing_output_no_update` BEFORE UPDATE ON `blowing_output` BEGIN SELECT RAISE(ABORT, 'blowing_output is append only'); END;
--> statement-breakpoint
CREATE TRIGGER `blowing_output_no_delete` BEFORE DELETE ON `blowing_output` BEGIN SELECT RAISE(ABORT, 'blowing_output is append only'); END;
