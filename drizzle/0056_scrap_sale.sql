CREATE TABLE `scrap_sale` (
	`id` text PRIMARY KEY NOT NULL,
	`stock_adjustment_id` text NOT NULL REFERENCES `stock_adjustment`(`id`),
	`cash_voucher_id` text NOT NULL REFERENCES `cash_voucher`(`id`),
	`material_id` text NOT NULL REFERENCES `material`(`id`),
	`warehouse` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`amount` integer NOT NULL,
	`state` text DEFAULT 'posted' NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`cancel_reason` text,
	`cancelled_by` text,
	`cancelled_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "scrap_sale_adjustment_unique" UNIQUE(`stock_adjustment_id`),
	CONSTRAINT "scrap_sale_voucher_unique" UNIQUE(`cash_voucher_id`),
	CONSTRAINT "scrap_sale_warehouse_allowed" CHECK(`warehouse` in ('van_phat', 'blowing_machine')),
	CONSTRAINT "scrap_sale_quantity_positive" CHECK(`quantity_micros` > 0),
	CONSTRAINT "scrap_sale_amount_positive" CHECK(`amount` > 0),
	CONSTRAINT "scrap_sale_state_allowed" CHECK(`state` in ('posted', 'cancel'))
);
--> statement-breakpoint
CREATE INDEX `scrap_sale_warehouse_created` ON `scrap_sale` (`warehouse`,`created_at`);
