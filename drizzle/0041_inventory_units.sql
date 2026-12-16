CREATE TABLE `stock_min_stock` (
	`item_id` text NOT NULL,
	`warehouse` text NOT NULL,
	`min_stock` integer NOT NULL,
	PRIMARY KEY(`item_id`, `warehouse`),
	CONSTRAINT "stock_min_stock_warehouse_allowed" CHECK("warehouse" in ('van_phat', 'blowing_machine')),
	CONSTRAINT "stock_min_stock_item" CHECK(length("item_id") > 0),
	CONSTRAINT "stock_min_stock_value" CHECK("min_stock" >= 0)
);
--> statement-breakpoint
-- Thresholds move off the item row and onto item x warehouse. A resin or an additive material was
-- always bought for the blowing machine; every other material and every product sat at Van Phat.
INSERT INTO `stock_min_stock` (`item_id`, `warehouse`, `min_stock`)
SELECT `id`, CASE WHEN `kind` in ('resin', 'additive') THEN 'blowing_machine' ELSE 'van_phat' END, `min_stock`
FROM `material` WHERE `min_stock` IS NOT NULL;
--> statement-breakpoint
INSERT INTO `stock_min_stock` (`item_id`, `warehouse`, `min_stock`)
SELECT `id`, 'van_phat', `min_stock` FROM `product` WHERE `min_stock` IS NOT NULL;
--> statement-breakpoint
CREATE TABLE `stock_adjustment_new` (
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
	CONSTRAINT "stock_adjustment_item" CHECK("material_id" is not null or "product_id" is not null),
	CONSTRAINT "stock_adjustment_book" CHECK("book_quantity_micros" >= 0),
	CONSTRAINT "stock_adjustment_actual" CHECK("actual_quantity_micros" >= 0),
	CONSTRAINT "stock_adjustment_delta" CHECK("delta_micros" = "actual_quantity_micros" - "book_quantity_micros"),
	CONSTRAINT "stock_adjustment_delta_nonzero" CHECK("delta_micros" <> 0)
);
--> statement-breakpoint
INSERT INTO `stock_adjustment_new` (`id`, `code`, `material_id`, `product_id`, `warehouse`, `unit`, `book_quantity_micros`, `actual_quantity_micros`, `delta_micros`, `note`, `created_by`, `created_at`)
SELECT `id`, `code`, `material_id`, `product_id`, `warehouse`, `unit`, `book_quantity_micros`, `actual_quantity_micros`, `delta_micros`, `note`, `created_by`, `created_at`
FROM `stock_adjustment`;
--> statement-breakpoint
DROP TABLE `stock_adjustment`;
--> statement-breakpoint
ALTER TABLE `stock_adjustment_new` RENAME TO `stock_adjustment`;
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_adjustment_code_unique` ON `stock_adjustment` (`code`);
--> statement-breakpoint
CREATE INDEX `stock_adjustment_item` ON `stock_adjustment` (`material_id`, `product_id`, `warehouse`);
--> statement-breakpoint
ALTER TABLE `material` DROP COLUMN `min_stock`;
--> statement-breakpoint
ALTER TABLE `product` DROP COLUMN `min_stock`;
