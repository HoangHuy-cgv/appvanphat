CREATE TABLE `account_opening_balance` (
  `account` text PRIMARY KEY,
  `opening_balance` integer NOT NULL DEFAULT 0,
  `updated_by` text,
  `updated_at` integer,
  CHECK (`account` in ('cash', 'sacom', 'acb', 'vietcom')),
  CHECK (`opening_balance` >= 0)
);
--> statement-breakpoint
INSERT OR IGNORE INTO `account_opening_balance` (`account`, `opening_balance`) VALUES ('sacom', 0), ('acb', 0), ('vietcom', 0), ('cash', 0);
