ALTER TABLE `work_order` ADD COLUMN `laminate_target_micros` integer;
--> statement-breakpoint
ALTER TABLE `work_order_stage` ADD COLUMN `claimed_at` integer;
--> statement-breakpoint
UPDATE `work_order_stage` SET `claimed_at` = `updated_at` WHERE `done_at` IS NULL AND `output_micros` > 0;
--> statement-breakpoint
UPDATE `work_order_stage` SET `claimed_at` = NULL WHERE `work_order_id` IN (SELECT `work_order_id` FROM `work_order_flag` WHERE `paused_at` IS NOT NULL);
