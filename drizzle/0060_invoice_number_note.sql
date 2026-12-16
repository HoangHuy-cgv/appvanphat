ALTER TABLE `sales_order` ADD COLUMN `invoice_number` text;
--> statement-breakpoint
ALTER TABLE `purchase_order` ADD COLUMN `invoice_number` text;
--> statement-breakpoint
ALTER TABLE `print_job` ADD COLUMN `invoice_number` text;
