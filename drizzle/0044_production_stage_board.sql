CREATE TABLE `work_order_stage` (
	`id` text PRIMARY KEY NOT NULL,
	`work_order_id` text NOT NULL,
	`stage` text NOT NULL,
	`sequence` integer NOT NULL,
	`output_micros` integer NOT NULL DEFAULT 0,
	`done_at` integer,
	`scrap_kind` text,
	`scrap_micros` integer,
	`reported_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "work_order_stage_work_order" FOREIGN KEY (`work_order_id`) REFERENCES `work_order` (`id`) ON DELETE CASCADE,
	CONSTRAINT "work_order_stage_allowed" CHECK(`stage` in ('laminate', 'cut', 'accessories')),
	CONSTRAINT "work_order_stage_sequence" CHECK(`sequence` >= 1),
	CONSTRAINT "work_order_stage_output" CHECK(`output_micros` >= 0),
	CONSTRAINT "work_order_stage_scrap_kind" CHECK(`scrap_kind` is null or `scrap_kind` in ('blown_plastic', 'laminated_film', 'mono_film')),
	CONSTRAINT "work_order_stage_scrap" CHECK(`scrap_micros` is null or (`scrap_micros` >= 0 and (`scrap_micros` = 0 or `scrap_kind` is not null))),
	CONSTRAINT "work_order_stage_tick" CHECK((`done_at` is null and `scrap_micros` is null) or (`done_at` is not null and `scrap_micros` is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_order_stage_step` ON `work_order_stage` (`work_order_id`, `stage`);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_order_stage_sequence` ON `work_order_stage` (`work_order_id`, `sequence`);
--> statement-breakpoint
CREATE INDEX `work_order_stage_stage` ON `work_order_stage` (`stage`);
--> statement-breakpoint
CREATE TABLE `work_order_flag` (
	`work_order_id` text PRIMARY KEY NOT NULL,
	`priority` integer NOT NULL DEFAULT 0,
	`paused_at` integer,
	`pause_reason` text,
	`updated_at` integer NOT NULL,
	CONSTRAINT "work_order_flag_work_order" FOREIGN KEY (`work_order_id`) REFERENCES `work_order` (`id`) ON DELETE CASCADE,
	CONSTRAINT "work_order_flag_priority" CHECK(`priority` in (0, 1)),
	CONSTRAINT "work_order_flag_pause" CHECK((`paused_at` is null) = (`pause_reason` is null)),
	CONSTRAINT "work_order_flag_reason" CHECK(`pause_reason` is null or length(trim(`pause_reason`)) > 0)
);
--> statement-breakpoint
INSERT INTO `work_order_flag` (`work_order_id`, `priority`, `paused_at`, `pause_reason`, `updated_at`)
SELECT `id`, 0, null, null, `updated_at` FROM `work_order`;
--> statement-breakpoint
INSERT INTO `work_order_stage` (`id`, `work_order_id`, `stage`, `sequence`, `output_micros`, `done_at`, `scrap_kind`, `scrap_micros`, `reported_by`, `created_at`, `updated_at`)
SELECT
	lower(hex(randomblob(16))),
	`s`.`work_order_id`,
	`s`.`step`,
	CASE `s`.`step` WHEN 'laminate' THEN 1 ELSE 2 END,
	`s`.`good_micros`,
	CASE WHEN `s`.`state` = 'done' THEN `s`.`reported_at` END,
	CASE WHEN `s`.`state` = 'done' THEN (
		SELECT `sc`.`kind` FROM `work_order_step_scrap` `sc`
		WHERE `sc`.`step_id` = `s`.`id` AND `sc`.`quantity_micros` > 0
		ORDER BY `sc`.`quantity_micros` DESC, `sc`.`kind` LIMIT 1
	) END,
	CASE WHEN `s`.`state` = 'done' THEN (
		SELECT coalesce(sum(`sc`.`quantity_micros`), 0) FROM `work_order_step_scrap` `sc`
		WHERE `sc`.`step_id` = `s`.`id`
	) END,
	`s`.`reported_by`,
	coalesce(`s`.`reported_at`, 0),
	coalesce(`s`.`reported_at`, 0)
FROM `work_order_step` `s`
WHERE `s`.`step` IN ('laminate', 'cut');
--> statement-breakpoint
INSERT INTO `work_order_stage` (`id`, `work_order_id`, `stage`, `sequence`, `output_micros`, `done_at`, `scrap_kind`, `scrap_micros`, `reported_by`, `created_at`, `updated_at`)
SELECT
	lower(hex(randomblob(16))),
	`s`.`work_order_id`,
	'accessories',
	3,
	max(`s`.`good_micros`),
	CASE WHEN sum(CASE WHEN `s`.`state` <> 'done' THEN 1 ELSE 0 END) = 0 THEN max(`s`.`reported_at`) END,
	CASE WHEN sum(CASE WHEN `s`.`state` <> 'done' THEN 1 ELSE 0 END) = 0 THEN (
		SELECT `sc`.`kind` FROM `work_order_step_scrap` `sc`
		JOIN `work_order_step` `st` ON `st`.`id` = `sc`.`step_id`
		WHERE `st`.`work_order_id` = `s`.`work_order_id` AND `st`.`step` IN ('fit_spout', 'fit_handle', 'fit_tag')
			AND `sc`.`quantity_micros` > 0
		ORDER BY `sc`.`quantity_micros` DESC, `sc`.`kind` LIMIT 1
	) END,
	CASE WHEN sum(CASE WHEN `s`.`state` <> 'done' THEN 1 ELSE 0 END) = 0 THEN (
		SELECT coalesce(sum(`sc`.`quantity_micros`), 0) FROM `work_order_step_scrap` `sc`
		JOIN `work_order_step` `st` ON `st`.`id` = `sc`.`step_id`
		WHERE `st`.`work_order_id` = `s`.`work_order_id` AND `st`.`step` IN ('fit_spout', 'fit_handle', 'fit_tag')
	) END,
	CASE WHEN sum(CASE WHEN `s`.`state` <> 'done' THEN 1 ELSE 0 END) = 0 THEN max(`s`.`reported_by`) END,
	coalesce(min(`s`.`reported_at`), 0),
	coalesce(max(`s`.`reported_at`), 0)
FROM `work_order_step` `s`
WHERE `s`.`step` IN ('fit_spout', 'fit_handle', 'fit_tag')
GROUP BY `s`.`work_order_id`;
