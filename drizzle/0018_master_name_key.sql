ALTER TABLE `partner` ADD COLUMN `name_key` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `partner_name_key_unique` ON `partner` (`name_key`);
--> statement-breakpoint
ALTER TABLE `material` ADD COLUMN `name_key` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `material_name_key_unique` ON `material` (`name_key`);
--> statement-breakpoint
ALTER TABLE `product` ADD COLUMN `name_key` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `product_name_key_unique` ON `product` (`name_key`);
