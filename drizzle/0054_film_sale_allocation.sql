PRAGMA defer_foreign_keys=TRUE;
--> statement-breakpoint
CREATE TABLE `__new_cash_voucher_line` (
	`id` text PRIMARY KEY NOT NULL,
	`cash_voucher_id` text NOT NULL REFERENCES `cash_voucher`(`id`),
	`reference_type` text NOT NULL,
	`reference_id` text NOT NULL,
	`allocated_amount` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "cash_voucher_line_ref_allowed" CHECK("reference_type" in ('sales_order', 'purchase_order', 'receipt', 'print_job', 'cash_voucher', 'film_sale')),
	CONSTRAINT "cash_voucher_line_amount_positive" CHECK("allocated_amount" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_cash_voucher_line`("id", "cash_voucher_id", "reference_type", "reference_id", "allocated_amount", "created_at", "updated_at") SELECT "id", "cash_voucher_id", "reference_type", "reference_id", "allocated_amount", "created_at", "updated_at" FROM `cash_voucher_line`;
--> statement-breakpoint
DROP TABLE `cash_voucher_line`;
--> statement-breakpoint
ALTER TABLE `__new_cash_voucher_line` RENAME TO `cash_voucher_line`;
--> statement-breakpoint
CREATE INDEX `cash_voucher_line_voucher` ON `cash_voucher_line` (`cash_voucher_id`);
--> statement-breakpoint
CREATE INDEX `cash_voucher_line_ref` ON `cash_voucher_line` (`reference_type`,`reference_id`);
