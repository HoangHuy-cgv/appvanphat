CREATE TABLE `work_order` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`origin` text NOT NULL,
	`sales_order_id` text,
	`sales_order_line_id` text,
	`product_id` text NOT NULL,
	`product_name` text NOT NULL,
	`product_group` text NOT NULL,
	`print_type` text NOT NULL,
	`route` text,
	`quantity_micros` integer NOT NULL,
	`state` text NOT NULL DEFAULT 'draft',
	`note` text,
	`rework_of_id` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`approved_at` integer,
	`done_at` integer,
	`updated_at` integer NOT NULL,
	CONSTRAINT "work_order_origin_allowed" CHECK("origin" in ('sales', 'stock')),
	CONSTRAINT "work_order_state_allowed" CHECK("state" in ('draft', 'ready', 'in_progress', 'done', 'cancel')),
	CONSTRAINT "work_order_product_group_allowed" CHECK("product_group" in ('laminated_pouch', 'laminated_roll', 'single_film_pouch', 'tui_ngcs')),
	CONSTRAINT "work_order_print_type_allowed" CHECK("print_type" in ('no_print', 'silk_screen', 'rotogravure', 'offset')),
	CONSTRAINT "work_order_route_allowed" CHECK("route" is null or "route" in ('in_house', 'combine', 'trading')),
	CONSTRAINT "work_order_quantity_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "work_order_sales_line" CHECK(("origin" = 'sales') = ("sales_order_id" is not null and "sales_order_line_id" is not null)),
	CONSTRAINT "work_order_stock_scope" CHECK("origin" <> 'stock' or ("product_group" = 'tui_ngcs' and "sales_order_id" is null and "sales_order_line_id" is null)),
	CONSTRAINT "work_order_done_at" CHECK("state" <> 'done' or "done_at" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_order_code_unique` ON `work_order` (`code`);
--> statement-breakpoint
CREATE INDEX `work_order_state` ON `work_order` (`state`);
--> statement-breakpoint
CREATE INDEX `work_order_sales_line` ON `work_order` (`sales_order_id`, `sales_order_line_id`);
--> statement-breakpoint
CREATE TABLE `work_order_material` (
	`id` text PRIMARY KEY NOT NULL,
	`work_order_id` text NOT NULL,
	`material_id` text NOT NULL,
	`product_id` text,
	`unit` text NOT NULL,
	`warehouse` text NOT NULL DEFAULT 'van_phat',
	`quantity_micros` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "work_order_material_work_order" FOREIGN KEY (`work_order_id`) REFERENCES `work_order` (`id`) ON DELETE CASCADE,
	CONSTRAINT "work_order_material_quantity_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "work_order_material_unit_allowed" CHECK("unit" in ('meter', 'kg', 'piece', 'roll')),
	CONSTRAINT "work_order_material_warehouse_allowed" CHECK("warehouse" = 'van_phat')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_order_material_line` ON `work_order_material` (`work_order_id`, `material_id`);
--> statement-breakpoint
CREATE TABLE `work_order_issue` (
	`id` text PRIMARY KEY NOT NULL,
	`work_order_id` text NOT NULL,
	`kind` text NOT NULL,
	`material_id` text NOT NULL,
	`product_id` text,
	`unit` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "work_order_issue_work_order" FOREIGN KEY (`work_order_id`) REFERENCES `work_order` (`id`) ON DELETE CASCADE,
	CONSTRAINT "work_order_issue_kind_allowed" CHECK("kind" in ('issue', 'issue_return')),
	CONSTRAINT "work_order_issue_signed" CHECK(("kind" = 'issue' and "quantity_micros" > 0) or ("kind" = 'issue_return' and "quantity_micros" < 0)),
	CONSTRAINT "work_order_issue_unit_allowed" CHECK("unit" in ('meter', 'kg', 'piece', 'roll'))
);
--> statement-breakpoint
CREATE INDEX `work_order_issue_order` ON `work_order_issue` (`work_order_id`, `created_at`);
--> statement-breakpoint
CREATE TABLE `work_order_step` (
	`id` text PRIMARY KEY NOT NULL,
	`work_order_id` text NOT NULL,
	`step` text NOT NULL,
	`sequence` integer NOT NULL,
	`machine` text,
	`state` text NOT NULL DEFAULT 'open',
	`good_micros` integer NOT NULL DEFAULT 0,
	`scrap_recorded` integer NOT NULL DEFAULT 0,
	`waste_warning` integer NOT NULL DEFAULT 0,
	`reported_by` text,
	`reported_at` integer,
	CONSTRAINT "work_order_step_work_order" FOREIGN KEY (`work_order_id`) REFERENCES `work_order` (`id`) ON DELETE CASCADE,
	CONSTRAINT "work_order_step_allowed" CHECK("step" in ('laminate', 'cut', 'fit_spout', 'fit_handle', 'fit_tag')),
	CONSTRAINT "work_order_step_sequence" CHECK("sequence" >= 1),
	CONSTRAINT "work_order_step_state_allowed" CHECK("state" in ('open', 'done')),
	CONSTRAINT "work_order_step_good" CHECK("good_micros" >= 0),
	CONSTRAINT "work_order_step_scrap_recorded" CHECK("state" <> 'done' or "scrap_recorded" = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_order_step_sequence` ON `work_order_step` (`work_order_id`, `sequence`);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_order_step_step` ON `work_order_step` (`work_order_id`, `step`);
--> statement-breakpoint
CREATE TABLE `work_order_step_scrap` (
	`id` text PRIMARY KEY NOT NULL,
	`step_id` text NOT NULL,
	`kind` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	CONSTRAINT "work_order_step_scrap_step" FOREIGN KEY (`step_id`) REFERENCES `work_order_step` (`id`) ON DELETE CASCADE,
	CONSTRAINT "work_order_step_scrap_kind_allowed" CHECK("kind" in ('blown_plastic', 'laminated_film', 'mono_film')),
	CONSTRAINT "work_order_step_scrap_quantity" CHECK("quantity_micros" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_order_step_scrap_kind` ON `work_order_step_scrap` (`step_id`, `kind`);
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
	CONSTRAINT "stock_ledger_entry_reference_allowed" CHECK("reference_type" in ('receipt', 'print_job', 'adjustment', 'work_order'))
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
