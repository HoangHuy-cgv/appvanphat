ALTER TABLE `employee` ADD `short_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `employee` ADD `email` text;--> statement-breakpoint
ALTER TABLE `employee` ADD `station` text;--> statement-breakpoint
ALTER TABLE `employee` ADD `use_app` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `employee` ADD `must_change_password` integer DEFAULT 1 NOT NULL;