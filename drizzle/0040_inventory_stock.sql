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
	CONSTRAINT "stock_ledger_entry_reference_allowed" CHECK("reference_type" in ('receipt', 'print_job', 'adjustment'))
);
--> statement-breakpoint
-- A goods receipt takes the warehouse of the purchase order it received, read through receipt.
-- Every other row predates the split and was physical output of Van Phat, so it lands in van_phat.
INSERT INTO `stock_ledger_entry_new` (`id`, `move`, `material_id`, `product_id`, `warehouse`, `unit`, `quantity_micros`, `reference_type`, `reference_id`, `reference_line_id`, `created_by`, `created_at`)
SELECT `id`, `move`, `material_id`, `product_id`,
	CASE WHEN `reference_type` = 'receipt' THEN coalesce((select `purchase_order`.`unit` from `receipt` join `purchase_order` on `purchase_order`.`id` = `receipt`.`purchase_order_id` where `receipt`.`id` = `stock_ledger_entry`.`reference_id`), 'van_phat') ELSE 'van_phat' END,
	`unit`, `quantity_micros`, `reference_type`, `reference_id`, `reference_line_id`, `created_by`, `created_at`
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
-- The rebuild drops the table, and a dropped table takes its triggers with it. Recreate both so the
-- ledger stays append-only after the rename.
CREATE TRIGGER `stock_ledger_entry_no_update` BEFORE UPDATE ON `stock_ledger_entry` BEGIN SELECT RAISE(ABORT, 'stock_ledger_entry is append only'); END;
--> statement-breakpoint
CREATE TRIGGER `stock_ledger_entry_no_delete` BEFORE DELETE ON `stock_ledger_entry` BEGIN SELECT RAISE(ABORT, 'stock_ledger_entry is append only'); END;
--> statement-breakpoint
ALTER TABLE `material` ADD COLUMN `min_stock` integer;
--> statement-breakpoint
ALTER TABLE `product` ADD COLUMN `min_stock` integer;
--> statement-breakpoint
CREATE TABLE `stock_adjustment` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`material_id` text,
	`product_id` text,
	`warehouse` text NOT NULL,
	`unit` text NOT NULL,
	`book_quantity_micros` integer NOT NULL,
	`actual_quantity_micros` integer NOT NULL,
	`delta_micros` integer NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "stock_adjustment_warehouse_allowed" CHECK("warehouse" in ('van_phat', 'blowing_machine')),
	CONSTRAINT "stock_adjustment_unit_allowed" CHECK("unit" in ('meter', 'kg', 'piece', 'roll')),
	CONSTRAINT "stock_adjustment_item" CHECK(("material_id" is not null) <> ("product_id" is not null)),
	CONSTRAINT "stock_adjustment_book" CHECK("book_quantity_micros" >= 0),
	CONSTRAINT "stock_adjustment_actual" CHECK("actual_quantity_micros" >= 0),
	CONSTRAINT "stock_adjustment_delta" CHECK("delta_micros" = "actual_quantity_micros" - "book_quantity_micros"),
	CONSTRAINT "stock_adjustment_delta_nonzero" CHECK("delta_micros" <> 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_adjustment_code_unique` ON `stock_adjustment` (`code`);
--> statement-breakpoint
CREATE INDEX `stock_adjustment_item` ON `stock_adjustment` (`material_id`, `product_id`, `warehouse`);
