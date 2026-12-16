ALTER TABLE `supplier` RENAME TO `supplier_old`;--> statement-breakpoint
DROP INDEX `supplier_code_unique`;--> statement-breakpoint
CREATE TABLE `supplier` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`payment_mode` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "supplier_kind_allowed" CHECK("supplier"."kind" in ('material', 'silk')),
	CONSTRAINT "supplier_payment_mode_allowed" CHECK("supplier"."payment_mode" in ('prepaid', 'postpaid')),
	CONSTRAINT "supplier_silk_postpaid" CHECK("supplier"."kind" <> 'silk' or "supplier"."payment_mode" = 'postpaid')
);--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_code_unique` ON `supplier` (`code`);--> statement-breakpoint
INSERT INTO `supplier` (`id`, `code`, `name`, `kind`, `payment_mode`, `created_at`, `updated_at`)
SELECT `id`, `code`, `name`, `kind`, CASE `term` WHEN 'immediate' THEN 'prepaid' ELSE 'postpaid' END, `created_at`, `updated_at`
FROM `supplier_old`;--> statement-breakpoint
DROP TABLE `supplier_old`;
