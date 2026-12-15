CREATE INDEX `stock_ledger_entry_warehouse_item_created` ON `stock_ledger_entry` (`warehouse`,`material_id`,`product_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `stock_ledger_entry_created` ON `stock_ledger_entry` (`created_at`);
