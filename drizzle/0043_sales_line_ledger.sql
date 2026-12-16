CREATE TABLE `sales_line_ledger` (
	`sales_order_line_id` text PRIMARY KEY NOT NULL,
	`produced_micros` integer DEFAULT 0 NOT NULL,
	`open_work_orders` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "sales_line_ledger_produced" CHECK("produced_micros" >= 0),
	CONSTRAINT "sales_line_ledger_open" CHECK("open_work_orders" >= 0)
);
--> statement-breakpoint
INSERT INTO `sales_line_ledger` (`sales_order_line_id`, `produced_micros`, `open_work_orders`, `updated_at`)
SELECT
	`w`.`sales_order_line_id`,
	COALESCE(SUM(CASE WHEN `s`.`step` = CASE WHEN `w`.`product_group` = 'laminated_roll' THEN 'laminate' ELSE 'cut' END THEN `s`.`good_micros` ELSE 0 END), 0),
	SUM(CASE WHEN `w`.`state` in ('draft', 'ready', 'in_progress') THEN 1 ELSE 0 END),
	CAST(strftime('%s', 'now') AS integer)
FROM `work_order` `w`
LEFT JOIN `work_order_step` `s` ON `s`.`work_order_id` = `w`.`id`
WHERE `w`.`sales_order_line_id` is not null and `w`.`state` <> 'cancel'
GROUP BY `w`.`sales_order_line_id`;
