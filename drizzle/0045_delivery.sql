CREATE TABLE `delivery` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`sales_order_id` text NOT NULL,
	`state` text NOT NULL DEFAULT 'delivery_draft',
	`is_return` integer NOT NULL DEFAULT 0,
	`return_against` text,
	`return_reason` text,
	`photo_key` text,
	`photo_uploaded_by` text,
	`posted_by` text,
	`posted_at` integer,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "delivery_code_unique" UNIQUE(`code`),
	CONSTRAINT "delivery_sales_order" FOREIGN KEY (`sales_order_id`) REFERENCES `sales_order` (`id`),
	CONSTRAINT "delivery_return_against" FOREIGN KEY (`return_against`) REFERENCES `delivery` (`id`),
	CONSTRAINT "delivery_state_allowed" CHECK(`state` in ('delivery_draft', 'delivery_done', 'cancel')),
	CONSTRAINT "delivery_return_shape" CHECK((`is_return` = 0 and `return_against` is null) or (`is_return` = 1 and `return_against` is not null and `return_reason` is not null and length(trim(`return_reason`)) > 0 and `photo_key` is not null))
);
--> statement-breakpoint
CREATE INDEX `delivery_order` ON `delivery` (`sales_order_id`);
--> statement-breakpoint
CREATE INDEX `delivery_return_against` ON `delivery` (`return_against`);
--> statement-breakpoint
CREATE TABLE `delivery_line` (
	`id` text PRIMARY KEY NOT NULL,
	`delivery_id` text NOT NULL,
	`sales_order_line_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`unit_price` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "delivery_line_delivery" FOREIGN KEY (`delivery_id`) REFERENCES `delivery` (`id`),
	CONSTRAINT "delivery_line_quantity_positive" CHECK(`quantity_micros` > 0)
);
--> statement-breakpoint
CREATE INDEX `delivery_line_delivery` ON `delivery_line` (`delivery_id`);
--> statement-breakpoint
CREATE INDEX `delivery_line_order_line` ON `delivery_line` (`sales_order_line_id`);
