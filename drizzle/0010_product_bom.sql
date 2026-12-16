CREATE TABLE `product_component` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`version` integer NOT NULL,
	`material_id` text NOT NULL,
	`quantity_micros` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "product_component_version_positive" CHECK("product_component"."version" >= 1),
	CONSTRAINT "product_component_quantity_positive" CHECK("product_component"."quantity_micros" > 0)
);
--> statement-breakpoint
CREATE INDEX `product_component_product_version` ON `product_component` (`product_id`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `product_component_line_unique` ON `product_component` (`product_id`,`version`,`material_id`);--> statement-breakpoint
CREATE TRIGGER `product_component_no_update` BEFORE UPDATE ON `product_component` BEGIN SELECT RAISE(ABORT, 'bom_version_locked'); END;--> statement-breakpoint
CREATE TRIGGER `product_component_no_delete` BEFORE DELETE ON `product_component` WHEN EXISTS (SELECT 1 FROM `product` WHERE `product`.`id` = OLD.`product_id`) BEGIN SELECT RAISE(ABORT, 'bom_version_locked'); END;