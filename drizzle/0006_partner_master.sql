CREATE TABLE `partner` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`tax_code` text,
	`is_customer` integer NOT NULL,
	`customer_payment_mode` text,
	`salesperson_id` text,
	`is_supplier` integer NOT NULL,
	`supplier_kind` text,
	`supplier_payment_mode` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "partner_has_role" CHECK("partner"."is_customer" = 1 or "partner"."is_supplier" = 1),
	CONSTRAINT "partner_customer_payment_mode" CHECK(("partner"."is_customer" = 1) = ("partner"."customer_payment_mode" is not null)),
	CONSTRAINT "partner_customer_payment_mode_allowed" CHECK("partner"."customer_payment_mode" in ('prepaid', 'postpaid')),
	CONSTRAINT "partner_salesperson_needs_customer" CHECK("partner"."is_customer" = 1 or "partner"."salesperson_id" is null),
	CONSTRAINT "partner_supplier_kind" CHECK(("partner"."is_supplier" = 1) = ("partner"."supplier_kind" is not null)),
	CONSTRAINT "partner_kind_allowed" CHECK("partner"."supplier_kind" in ('material', 'silk')),
	CONSTRAINT "partner_supplier_payment_mode" CHECK(("partner"."is_supplier" = 1) = ("partner"."supplier_payment_mode" is not null)),
	CONSTRAINT "partner_supplier_payment_mode_allowed" CHECK("partner"."supplier_payment_mode" in ('prepaid', 'postpaid')),
	CONSTRAINT "partner_silk_postpaid" CHECK("partner"."supplier_kind" <> 'silk' or "partner"."supplier_payment_mode" = 'postpaid'),
	CONSTRAINT "partner_status_allowed" CHECK("partner"."status" in ('active', 'inactive'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `partner_code_unique` ON `partner` (`code`);--> statement-breakpoint
CREATE INDEX `partner_status_code` ON `partner` (`status`,`code`);--> statement-breakpoint
DROP TABLE `customer`;--> statement-breakpoint
DROP TABLE `supplier`;
