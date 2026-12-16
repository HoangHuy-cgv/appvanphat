CREATE TABLE `film_purchase` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`seller` text NOT NULL,
	`partner_id` text,
	`film_sale_id` text,
	`material_id` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`quantity_unit` text DEFAULT 'kg' NOT NULL,
	`unit` text DEFAULT 'blowing_machine' NOT NULL,
	`unit_price` integer NOT NULL,
	`subtotal` integer NOT NULL,
	`vat_rate` integer DEFAULT 8 NOT NULL,
	`vat_amount` integer NOT NULL,
	`total` integer NOT NULL,
	`warehouse` text DEFAULT 'van_phat' NOT NULL,
	`state` text DEFAULT 'posted' NOT NULL,
	`note` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "film_purchase_seller_allowed" CHECK("seller" in ('blowing_machine', 'tue_nhi')),
	CONSTRAINT "film_purchase_partner_shape" CHECK(("seller" = 'blowing_machine' and "partner_id" is null and "film_sale_id" is not null) or ("seller" = 'tue_nhi' and "partner_id" is not null and "film_sale_id" is null)),
	CONSTRAINT "film_purchase_quantity_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "film_purchase_quantity_unit" CHECK("quantity_unit" = 'kg'),
	CONSTRAINT "film_purchase_unit" CHECK("unit" = 'blowing_machine'),
	CONSTRAINT "film_purchase_price_positive" CHECK("unit_price" > 0),
	CONSTRAINT "film_purchase_subtotal_positive" CHECK("subtotal" > 0),
	CONSTRAINT "film_purchase_subtotal_matches" CHECK("subtotal" = round("quantity_micros" * "unit_price" / 1000000.0)),
	CONSTRAINT "film_purchase_vat_rate" CHECK("vat_rate" = 8),
	CONSTRAINT "film_purchase_vat_matches" CHECK("vat_amount" = round("subtotal" * 8 / 100.0)),
	CONSTRAINT "film_purchase_total_matches" CHECK("total" = "subtotal" + "vat_amount"),
	CONSTRAINT "film_purchase_warehouse" CHECK("warehouse" = 'van_phat'),
	CONSTRAINT "film_purchase_state_allowed" CHECK("state" in ('posted', 'cancel'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `film_purchase_code_unique` ON `film_purchase` (`code`);
--> statement-breakpoint
CREATE UNIQUE INDEX `film_purchase_sale_unique` ON `film_purchase` (`film_sale_id`);
--> statement-breakpoint
CREATE INDEX `film_purchase_created` ON `film_purchase` (`created_at`);
--> statement-breakpoint
CREATE INDEX `film_purchase_material` ON `film_purchase` (`material_id`);
--> statement-breakpoint
CREATE INDEX `film_purchase_partner` ON `film_purchase` (`partner_id`);
--> statement-breakpoint
CREATE TABLE `tue_nhi_film_sale` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`partner_id` text NOT NULL,
	`material_id` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`quantity_unit` text DEFAULT 'kg' NOT NULL,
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
	CONSTRAINT "tue_nhi_film_sale_quantity_positive" CHECK("quantity_micros" > 0),
	CONSTRAINT "tue_nhi_film_sale_quantity_unit" CHECK("quantity_unit" = 'kg'),
	CONSTRAINT "tue_nhi_film_sale_price_positive" CHECK("unit_price" > 0),
	CONSTRAINT "tue_nhi_film_sale_subtotal_positive" CHECK("subtotal" > 0),
	CONSTRAINT "tue_nhi_film_sale_subtotal_matches" CHECK("subtotal" = round("quantity_micros" * "unit_price" / 1000000.0)),
	CONSTRAINT "tue_nhi_film_sale_vat_rate" CHECK("vat_rate" = 8),
	CONSTRAINT "tue_nhi_film_sale_vat_matches" CHECK("vat_amount" = round("subtotal" * 8 / 100.0)),
	CONSTRAINT "tue_nhi_film_sale_total_matches" CHECK("total" = "subtotal" + "vat_amount"),
	CONSTRAINT "tue_nhi_film_sale_state_allowed" CHECK("state" in ('posted', 'cancel'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tue_nhi_film_sale_code_unique` ON `tue_nhi_film_sale` (`code`);
--> statement-breakpoint
CREATE INDEX `tue_nhi_film_sale_created` ON `tue_nhi_film_sale` (`created_at`);
--> statement-breakpoint
CREATE INDEX `tue_nhi_film_sale_material` ON `tue_nhi_film_sale` (`material_id`);
--> statement-breakpoint
CREATE INDEX `tue_nhi_film_sale_partner` ON `tue_nhi_film_sale` (`partner_id`);
