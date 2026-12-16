PRAGMA defer_foreign_keys=TRUE;
--> statement-breakpoint
CREATE TABLE `__new_receipt` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`purchase_order_id` text NOT NULL REFERENCES `purchase_order`(`id`),
	`state` text DEFAULT 'receipt_draft' NOT NULL,
	`is_return` integer DEFAULT 0 NOT NULL,
	`return_against` text REFERENCES `__new_receipt`(`id`),
	`return_reason` text,
	`proof_photo_key` text,
	`note` text,
	`created_by` text NOT NULL,
	`posted_by` text,
	`posted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "receipt_state_allowed" CHECK("state" in ('receipt_draft', 'receipt_done', 'cancel')),
	CONSTRAINT "receipt_return_fields" CHECK((("is_return" = 1) = ("return_against" is not null and "return_reason" is not null)) and ("is_return" = 1 or "proof_photo_key" is null) and ("is_return" = 0 or "state" in ('receipt_draft', 'cancel') or "proof_photo_key" is not null)),
	CONSTRAINT "receipt_return_reason_allowed" CHECK("return_reason" is null or "return_reason" in ('wrong_spec', 'damaged', 'print_error')),
	CONSTRAINT "receipt_posted_fields" CHECK(("state" = 'receipt_done') = ("posted_at" is not null))
);
--> statement-breakpoint
INSERT INTO `__new_receipt`("id", "code", "purchase_order_id", "state", "is_return", "return_against", "return_reason", "proof_photo_key", "note", "created_by", "posted_by", "posted_at", "created_at", "updated_at") SELECT "id", "code", "purchase_order_id", "state", "is_return", "return_against", "return_reason", "proof_photo_key", "note", "created_by", "posted_by", "posted_at", "created_at", "updated_at" FROM `receipt`;
--> statement-breakpoint
DROP TABLE `receipt`;
--> statement-breakpoint
ALTER TABLE `__new_receipt` RENAME TO `receipt`;
--> statement-breakpoint
CREATE UNIQUE INDEX `receipt_code_unique` ON `receipt` (`code`);
--> statement-breakpoint
CREATE INDEX `receipt_purchase_order` ON `receipt` (`purchase_order_id`);
