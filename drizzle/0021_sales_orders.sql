CREATE TABLE `sales_order` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`customer_id` text NOT NULL,
	`brand` text,
	`payment_mode` text NOT NULL,
	`vat_rate` integer DEFAULT 8 NOT NULL,
	`order_type` text,
	`design_file_key` text,
	`design_file_at` integer,
	`state` text DEFAULT 'draft' NOT NULL,
	`sent_at` integer,
	`first_sent_at` integer,
	`purchase_noted` integer DEFAULT 0 NOT NULL,
	`cylinder_quantity` integer DEFAULT 0 NOT NULL,
	`cylinder_unit_price` integer DEFAULT 0 NOT NULL,
	`plate_fee` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "sales_order_state_allowed" CHECK("sales_order"."state" in ('draft', 'sale', 'cancel')),
	CONSTRAINT "sales_order_payment_mode_allowed" CHECK("sales_order"."payment_mode" in ('prepaid', 'postpaid')),
	CONSTRAINT "sales_order_type_allowed" CHECK("sales_order"."order_type" is null or "sales_order"."order_type" in ('new_print', 'reprint', 'reprint_edit')),
	CONSTRAINT "sales_order_vat_rate" CHECK("sales_order"."vat_rate" = 8),
	CONSTRAINT "sales_order_tool_amounts" CHECK("sales_order"."cylinder_quantity" >= 0 and "sales_order"."cylinder_unit_price" >= 0 and "sales_order"."plate_fee" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_order_code_unique` ON `sales_order` (`code`);--> statement-breakpoint
CREATE INDEX `sales_order_customer_state` ON `sales_order` (`customer_id`,`state`);--> statement-breakpoint
CREATE TABLE `sales_order_line` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL REFERENCES `sales_order`(`id`),
	`product_id` text NOT NULL,
	`product_name` text NOT NULL,
	`product_group` text NOT NULL,
	`print_type` text NOT NULL,
	`route` text,
	`quantity` integer NOT NULL,
	`unit_price` integer,
	`delivery_date` text,
	`spec_json` text NOT NULL,
	`bom_version` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "sales_order_line_group_allowed" CHECK("sales_order_line"."product_group" in ('laminated_pouch', 'laminated_roll', 'single_film_pouch', 'tui_ngcs')),
	CONSTRAINT "sales_order_line_print_allowed" CHECK("sales_order_line"."print_type" in ('no_print', 'silk_screen', 'rotogravure', 'offset')),
	CONSTRAINT "sales_order_line_route_allowed" CHECK("sales_order_line"."route" is null or "sales_order_line"."route" in ('in_house', 'combine', 'trading')),
	CONSTRAINT "sales_order_line_quantity_positive" CHECK("sales_order_line"."quantity" > 0),
	CONSTRAINT "sales_order_line_price_positive" CHECK("sales_order_line"."unit_price" is null or "sales_order_line"."unit_price" > 0)
);
--> statement-breakpoint
CREATE INDEX `sales_order_line_order` ON `sales_order_line` (`order_id`);--> statement-breakpoint
CREATE TABLE `sales_quantity_lock` (
	`id` text PRIMARY KEY NOT NULL,
	`line_id` text NOT NULL UNIQUE REFERENCES `sales_order_line`(`id`),
	`quantity` integer NOT NULL,
	`actor_id` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT "sales_quantity_lock_positive" CHECK("sales_quantity_lock"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE `product` ADD COLUMN `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `material` ADD COLUMN `status` text DEFAULT 'active' NOT NULL;
