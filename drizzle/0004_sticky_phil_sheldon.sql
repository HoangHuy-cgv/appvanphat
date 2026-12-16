CREATE TABLE `material` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `material_code_unique` ON `material` (`code`);--> statement-breakpoint
CREATE TABLE `supplier` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`term` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "supplier_kind_allowed" CHECK("supplier"."kind" in ('material', 'silk')),
	CONSTRAINT "supplier_term_allowed" CHECK("supplier"."term" in ('immediate', 'credit')),
	CONSTRAINT "supplier_silk_credit" CHECK("supplier"."kind" <> 'silk' or "supplier"."term" = 'credit')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_code_unique` ON `supplier` (`code`);