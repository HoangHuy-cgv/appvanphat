CREATE TABLE `__print_tool_new` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`partner_id` text,
	`product` text NOT NULL,
	`location` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`partner_id`) REFERENCES `partner`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "print_tool_product" CHECK(length("product") between 1 and 200),
	CONSTRAINT "print_tool_location_allowed" CHECK("location" in ('vanphat', 'trang_tin', 'kien_tam', 'tue_nhi', 'at_customer'))
);
--> statement-breakpoint
DROP TABLE `print_tool`;--> statement-breakpoint
ALTER TABLE `__print_tool_new` RENAME TO `print_tool`;--> statement-breakpoint
CREATE UNIQUE INDEX `print_tool_code_unique` ON `print_tool` (`code`);--> statement-breakpoint
CREATE INDEX `print_tool_partner` ON `print_tool` (`partner_id`);
