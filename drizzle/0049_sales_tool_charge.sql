CREATE TABLE `sales_tool_charge` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`sales_order_id` text NOT NULL,
	`print_tool_id` text NOT NULL,
	`amount` integer NOT NULL,
	`vat_rate` integer DEFAULT 8 NOT NULL,
	`vat_amount` integer NOT NULL,
	`total` integer NOT NULL,
	`state` text DEFAULT 'draft' NOT NULL,
	`charge_month` text NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`approved_by` text,
	`approved_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`sales_order_id`) REFERENCES `sales_order`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sales_tool_charge_amount_positive" CHECK("amount" > 0),
	CONSTRAINT "sales_tool_charge_vat_rate" CHECK("vat_rate" = 8),
	CONSTRAINT "sales_tool_charge_vat_matches" CHECK("vat_amount" = round("amount" * 8 / 100.0)),
	CONSTRAINT "sales_tool_charge_total_matches" CHECK("total" = "amount" + "vat_amount"),
	CONSTRAINT "sales_tool_charge_state_allowed" CHECK("state" in ('draft', 'approved', 'cancel')),
	CONSTRAINT "sales_tool_charge_month" CHECK(length("charge_month") = 7),
	CONSTRAINT "sales_tool_charge_approval_shape" CHECK(("state" = 'approved') = ("approved_by" is not null and "approved_at" is not null)),
	CONSTRAINT "sales_tool_charge_self_approval" CHECK("approved_by" is null or "approved_by" <> "created_by")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_tool_charge_code_unique` ON `sales_tool_charge` (`code`);
--> statement-breakpoint
CREATE INDEX `sales_tool_charge_order_state` ON `sales_tool_charge` (`sales_order_id`, `state`);
--> statement-breakpoint
CREATE INDEX `sales_tool_charge_print_tool` ON `sales_tool_charge` (`print_tool_id`);
