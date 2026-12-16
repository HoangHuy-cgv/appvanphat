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
	CONSTRAINT "stock_ledger_entry_reference_allowed" CHECK("reference_type" in ('receipt', 'print_job', 'adjustment', 'work_order', 'delivery'))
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
CREATE TRIGGER `delivery_immutable_update` BEFORE UPDATE ON `delivery`
WHEN OLD.`state` <> 'delivery_draft'
BEGIN SELECT RAISE(ABORT, 'a posted delivery is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `delivery_immutable_delete` BEFORE DELETE ON `delivery`
WHEN OLD.`state` <> 'delivery_draft'
BEGIN SELECT RAISE(ABORT, 'a posted delivery is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `delivery_line_immutable_insert` BEFORE INSERT ON `delivery_line`
WHEN (SELECT `state` FROM `delivery` WHERE `id` = NEW.`delivery_id`) <> 'delivery_draft'
BEGIN SELECT RAISE(ABORT, 'a posted delivery line is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `delivery_line_immutable_update` BEFORE UPDATE ON `delivery_line`
WHEN (SELECT `state` FROM `delivery` WHERE `id` = OLD.`delivery_id`) <> 'delivery_draft'
  OR (SELECT `state` FROM `delivery` WHERE `id` = NEW.`delivery_id`) <> 'delivery_draft'
BEGIN SELECT RAISE(ABORT, 'a posted delivery line is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `delivery_line_immutable_delete` BEFORE DELETE ON `delivery_line`
WHEN (SELECT `state` FROM `delivery` WHERE `id` = OLD.`delivery_id`) <> 'delivery_draft'
BEGIN SELECT RAISE(ABORT, 'a posted delivery line is immutable'); END;
