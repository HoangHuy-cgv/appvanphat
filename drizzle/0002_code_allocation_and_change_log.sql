CREATE TABLE `change_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text NOT NULL,
	`field` text NOT NULL,
	`before` text,
	`after` text,
	`reason` text,
	`actor_id` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `change_log_entity_at` ON `change_log` (`entity`,`entity_id`,`at`);--> statement-breakpoint
CREATE TABLE `code_allocation` (
	`series` text NOT NULL,
	`request_id` text NOT NULL,
	`value` integer NOT NULL,
	`allocated_at` integer NOT NULL,
	PRIMARY KEY(`series`, `request_id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `code_allocation_series_value` ON `code_allocation` (`series`,`value`);--> statement-breakpoint
CREATE TRIGGER `change_log_no_update` BEFORE UPDATE ON `change_log` BEGIN SELECT RAISE(ABORT, 'change_log is append only'); END;--> statement-breakpoint
CREATE TRIGGER `change_log_no_delete` BEFORE DELETE ON `change_log` BEGIN SELECT RAISE(ABORT, 'change_log is append only'); END;--> statement-breakpoint
CREATE TRIGGER `code_allocation_no_update` BEFORE UPDATE ON `code_allocation` BEGIN SELECT RAISE(ABORT, 'code_allocation is append only'); END;--> statement-breakpoint
CREATE TRIGGER `code_allocation_no_delete` BEFORE DELETE ON `code_allocation` BEGIN SELECT RAISE(ABORT, 'code_allocation is append only'); END;
