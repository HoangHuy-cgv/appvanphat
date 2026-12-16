UPDATE `material` SET `material_group` = 'accessory' WHERE `material_group` IS NULL OR trim(`material_group`) = '';
--> statement-breakpoint
PRAGMA defer_foreign_keys=TRUE;
--> statement-breakpoint
CREATE TABLE `__new_material` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`name_key` text,
	`material_group` text NOT NULL,
	`material_spec` text,
	`material_unit` text,
	`status` text DEFAULT 'active' NOT NULL,
	`full_name` text,
	`width_mm` integer,
	`thickness_mic` integer,
	`kind` text,
	`pack_kg` integer,
	`mix_note` text,
	`size_mm` integer,
	`colour` text,
	`length_mm` integer,
	`height_mm` integer,
	`ply` integer,
	CONSTRAINT "material_group_allowed" CHECK("material_group" in ('film', 'chemical', 'accessory', 'packaging', 'scrap'))
);
--> statement-breakpoint
INSERT INTO `__new_material`("id", "code", "name", "created_at", "updated_at", "name_key", "material_group", "material_spec", "material_unit", "status", "full_name", "width_mm", "thickness_mic", "kind", "pack_kg", "mix_note", "size_mm", "colour", "length_mm", "height_mm", "ply") SELECT "id", "code", "name", "created_at", "updated_at", "name_key", "material_group", "material_spec", "material_unit", "status", "full_name", "width_mm", "thickness_mic", "kind", "pack_kg", "mix_note", "size_mm", "colour", "length_mm", "height_mm", "ply" FROM `material`;
--> statement-breakpoint
DROP TABLE `material`;
--> statement-breakpoint
ALTER TABLE `__new_material` RENAME TO `material`;
--> statement-breakpoint
CREATE UNIQUE INDEX `material_code_unique` ON `material` (`code`);
--> statement-breakpoint
CREATE UNIQUE INDEX `material_name_key_unique` ON `material` (`name_key`);
