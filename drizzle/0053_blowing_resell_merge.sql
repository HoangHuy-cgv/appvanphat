CREATE TABLE `blowing_film_sale_new` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`buyer` text NOT NULL,
	`partner_id` text,
	`material_id` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`quantity_unit` text DEFAULT 'kg' NOT NULL,
	`unit` text DEFAULT 'blowing_machine' NOT NULL,
	`unit_price` integer NOT NULL,
	`subtotal` integer NOT NULL,
	`vat_rate` integer DEFAULT 8 NOT NULL,
	`vat_amount` integer NOT NULL,
	`total` integer NOT NULL,
	`state` text DEFAULT 'posted' NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "blowing_film_sale_buyer_allowed" CHECK("buyer" in ('van_phat', 'tue_nhi')),
	CONSTRAINT "blowing_film_sale_partner_shape" CHECK(("buyer" = 'van_phat') or ("buyer" = 'tue_nhi' and "partner_id" is not null)),
	CONSTRAINT "blowing_film_sale_quantity_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "blowing_film_sale_quantity_unit" CHECK("quantity_unit" = 'kg'),
	CONSTRAINT "blowing_film_sale_unit" CHECK("unit" = 'blowing_machine'),
	CONSTRAINT "blowing_film_sale_price_positive" CHECK("unit_price" > 0),
	CONSTRAINT "blowing_film_sale_subtotal_positive" CHECK("subtotal" > 0),
	CONSTRAINT "blowing_film_sale_subtotal_matches" CHECK("subtotal" = round("quantity_micros" * "unit_price" / 1000000.0)),
	CONSTRAINT "blowing_film_sale_vat_rate" CHECK("vat_rate" = 8),
	CONSTRAINT "blowing_film_sale_vat_matches" CHECK("vat_amount" = round("subtotal" * 8 / 100.0)),
	CONSTRAINT "blowing_film_sale_total_matches" CHECK("total" = "subtotal" + "vat_amount"),
	CONSTRAINT "blowing_film_sale_state_allowed" CHECK("state" in ('posted', 'cancel'))
);
--> statement-breakpoint
INSERT INTO `blowing_film_sale_new` (`id`, `code`, `buyer`, `partner_id`, `material_id`, `quantity_micros`, `quantity_unit`, `unit`, `unit_price`, `subtotal`, `vat_rate`, `vat_amount`, `total`, `state`, `note`, `created_by`, `created_at`, `updated_at`)
SELECT `id`, `code`, `buyer`, `partner_id`, `material_id`, `quantity_micros`, `quantity_unit`, `unit`, `unit_price`, `subtotal`, `vat_rate`, `vat_amount`, `total`, `state`, `note`, `created_by`, `created_at`, `updated_at`
FROM `blowing_film_sale`;
--> statement-breakpoint
DROP TABLE `blowing_film_sale`;
--> statement-breakpoint
ALTER TABLE `blowing_film_sale_new` RENAME TO `blowing_film_sale`;
--> statement-breakpoint
CREATE UNIQUE INDEX `blowing_film_sale_code_unique` ON `blowing_film_sale` (`code`);
--> statement-breakpoint
CREATE INDEX `blowing_film_sale_created` ON `blowing_film_sale` (`created_at`);
--> statement-breakpoint
CREATE INDEX `blowing_film_sale_material` ON `blowing_film_sale` (`material_id`);
--> statement-breakpoint
CREATE INDEX `blowing_film_sale_partner` ON `blowing_film_sale` (`partner_id`);
--> statement-breakpoint
DROP TABLE `tue_nhi_film_sale`;
