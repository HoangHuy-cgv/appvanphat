CREATE TABLE `cash_transfer` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`from_account` text NOT NULL,
	`to_account` text NOT NULL,
	`unit` text DEFAULT 'van_phat' NOT NULL,
	`amount` integer NOT NULL,
	`note` text,
	`state` text DEFAULT 'posted' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "cash_transfer_accounts_allowed" CHECK("cash_transfer"."from_account" in ('cash', 'sacom', 'acb', 'vietcom') and "cash_transfer"."to_account" in ('cash', 'sacom', 'acb', 'vietcom')),
	CONSTRAINT "cash_transfer_accounts_differ" CHECK("cash_transfer"."from_account" <> "cash_transfer"."to_account"),
	CONSTRAINT "cash_transfer_amount_positive" CHECK("cash_transfer"."amount" > 0),
	CONSTRAINT "cash_transfer_unit_allowed" CHECK("cash_transfer"."unit" in ('van_phat', 'blowing_machine')),
	CONSTRAINT "cash_transfer_state_allowed" CHECK("cash_transfer"."state" in ('posted', 'cancel'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cash_transfer_code_unique` ON `cash_transfer` (`code`);
--> statement-breakpoint
CREATE INDEX `cash_transfer_created` ON `cash_transfer` (`created_at`);
