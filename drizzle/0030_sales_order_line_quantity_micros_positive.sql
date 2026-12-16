PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE `__new_sales_order_line` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL REFERENCES `sales_order`(`id`),
	`product_id` text NOT NULL,
	`product_name` text NOT NULL,
	`product_group` text NOT NULL,
	`print_type` text NOT NULL,
	`route` text,
	`quantity` integer NOT NULL,
	`quantity_micros` integer DEFAULT 0 NOT NULL,
	`unit_price` integer,
	`delivery_date` text,
	`design_file_key` text,
	`spec_json` text NOT NULL,
	`bom_version` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "sales_order_line_group_allowed" CHECK("product_group" in ('laminated_pouch', 'laminated_roll', 'single_film_pouch', 'tui_ngcs')),
	CONSTRAINT "sales_order_line_print_allowed" CHECK("print_type" in ('no_print', 'silk_screen', 'rotogravure', 'offset')),
	CONSTRAINT "sales_order_line_route_allowed" CHECK("route" is null or "route" in ('in_house', 'combine', 'trading')),
	CONSTRAINT "sales_order_line_quantity_positive" CHECK("quantity" > 0),
	CONSTRAINT "sales_order_line_quantity_micros_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "sales_order_line_price_positive" CHECK("unit_price" is null or "unit_price" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_sales_order_line`("id", "order_id", "product_id", "product_name", "product_group", "print_type", "route", "quantity", "quantity_micros", "unit_price", "delivery_date", "design_file_key", "spec_json", "bom_version", "created_at", "updated_at") SELECT "id", "order_id", "product_id", "product_name", "product_group", "print_type", "route", "quantity", "quantity_micros", "unit_price", "delivery_date", "design_file_key", "spec_json", "bom_version", "created_at", "updated_at" FROM `sales_order_line`;
--> statement-breakpoint
DROP TABLE `sales_order_line`;
--> statement-breakpoint
ALTER TABLE `__new_sales_order_line` RENAME TO `sales_order_line`;
--> statement-breakpoint
CREATE INDEX `sales_order_line_order` ON `sales_order_line` (`order_id`);
