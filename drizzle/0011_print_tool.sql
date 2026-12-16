CREATE TABLE `print_tool` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`partner_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price` integer NOT NULL,
	`location` text NOT NULL,
	`paid` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "print_tool_quantity" CHECK("print_tool"."quantity" >= 1),
	CONSTRAINT "print_tool_unit_price" CHECK("print_tool"."unit_price" > 0),
	CONSTRAINT "print_tool_location_allowed" CHECK("print_tool"."location" in ('vanphat', 'trang_tin', 'kien_tam', 'tue_nhi', 'at_customer')),
	CONSTRAINT "print_tool_paid" CHECK("print_tool"."paid" in (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `print_tool_code_unique` ON `print_tool` (`code`);--> statement-breakpoint
CREATE INDEX `print_tool_partner` ON `print_tool` (`partner_id`);