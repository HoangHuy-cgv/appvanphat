ALTER TABLE `blowing_film_sale` ADD COLUMN `invoiced` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `blowing_film_sale` ADD COLUMN `invoice_number` text;
