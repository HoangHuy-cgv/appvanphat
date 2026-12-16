PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE `__new_employee` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`full_name` text,
	`phone` text NOT NULL,
	`role` text NOT NULL,
	`user_id` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`email` text,
	`station` text,
	`must_change_password` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_employee`("id", "code", "name", "full_name", "phone", "role", "user_id", "status", "created_at", "email", "station", "must_change_password") SELECT "id", "code", CASE WHEN trim("short_name") = '' THEN "name" ELSE "short_name" END, "name", "phone", "role", "user_id", "status", "created_at", "email", "station", "must_change_password" FROM `employee`;--> statement-breakpoint
DROP TABLE `employee`;--> statement-breakpoint
ALTER TABLE `__new_employee` RENAME TO `employee`;--> statement-breakpoint
CREATE UNIQUE INDEX `employee_code_unique` ON `employee` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `employee_phone_unique` ON `employee` (`phone`);--> statement-breakpoint
CREATE UNIQUE INDEX `employee_user_id_unique` ON `employee` (`user_id`);--> statement-breakpoint
UPDATE "user" SET "name" = (SELECT "employee"."name" FROM "employee" WHERE "employee"."user_id" = "user"."id") WHERE "user"."id" IN (SELECT "user_id" FROM "employee" WHERE "name" <> '');
