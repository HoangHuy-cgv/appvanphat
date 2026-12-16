PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE `__new_product` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text,
	`product_group` text NOT NULL,
	`print_type` text NOT NULL,
	`pouch_style` text,
	`seal_type` text,
	`closure` text,
	`features` text NOT NULL,
	`handle_type` text DEFAULT 'none' NOT NULL,
	`cut_pitch_mm` integer,
	`web_width_mm` integer,
	`finished_width_mm` integer,
	`length_mm` integer,
	`width_mm` integer,
	`thickness_mic` integer,
	`bottom_gusset_mm` integer,
	`side_gusset_mm` integer,
	`size_class` text,
	`colour` text,
	`material_spec` text,
	`selling_price` integer,
	`silk_print_price` integer CONSTRAINT "product_silk_print_price" CHECK("silk_print_price" is null or ("silk_print_price" >= 0 and "product_group" = 'tui_ngcs')),
	`customer_id` text,
	`pending_plate_fee` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`full_name` text,
	CONSTRAINT "product_group_allowed" CHECK("__new_product"."product_group" in ('laminated_pouch', 'laminated_roll', 'single_film_pouch', 'tui_ngcs')),
	CONSTRAINT "product_print_type_allowed" CHECK("__new_product"."print_type" in ('no_print', 'silk_screen', 'rotogravure', 'offset')),
	CONSTRAINT "product_pouch_style_allowed" CHECK("__new_product"."pouch_style" is null or "__new_product"."pouch_style" in ('stand_up_pouch', 'three_side_seal', 'side_gusset', 'flat_bottom_pouch', 'quad_seal', 'pillow_bag', 't_shirt_bag', 'die_cut_handle', 'adhesive_tape_bag', 'flat_open_bag')),
	CONSTRAINT "product_pouch_style_shape" CHECK("__new_product"."product_group" <> 'laminated_roll' or "__new_product"."pouch_style" is null),
	CONSTRAINT "product_seal_type_allowed" CHECK("__new_product"."seal_type" is null or "__new_product"."seal_type" in ('back_center', 'back_offset', 'none')),
	CONSTRAINT "product_closure_allowed" CHECK("__new_product"."closure" is null or "__new_product"."closure" in ('open', 'zipper', 'zipper_slider', 'adhesive_tape', 'spout')),
	CONSTRAINT "product_handle_type_allowed" CHECK("__new_product"."handle_type" in ('none', 'fit_handle')),
	CONSTRAINT "product_size_class_allowed" CHECK("__new_product"."size_class" is null or "__new_product"."size_class" in ('large', 'medium', 'small')),
	CONSTRAINT "product_colour_allowed" CHECK("__new_product"."colour" is null or "__new_product"."colour" in ('red', 'black', 'yellow', 'pink', 'purple', 'blue', 'sea_blue', 'white', 'silver')),
	CONSTRAINT "product_tui_ngcs_spout" CHECK("__new_product"."product_group" <> 'tui_ngcs' or "__new_product"."closure" = 'spout'),
	CONSTRAINT "product_tui_ngcs_stock" CHECK("__new_product"."product_group" <> 'tui_ngcs' or ("__new_product"."size_class" is not null and "__new_product"."colour" is not null)),
	CONSTRAINT "product_tui_ngcs_style" CHECK("__new_product"."product_group" <> 'tui_ngcs' or "__new_product"."pouch_style" = 'stand_up_pouch'),
	CONSTRAINT "product_tui_ngcs_print" CHECK("__new_product"."product_group" <> 'tui_ngcs' or "__new_product"."print_type" = 'silk_screen'),
	CONSTRAINT "product_tag_scope" CHECK("__new_product"."product_group" not in ('single_film_pouch', 'tui_ngcs') or instr("__new_product"."features", '"tag"') = 0),
	CONSTRAINT "product_stock_fields" CHECK("__new_product"."product_group" = 'tui_ngcs' or ("__new_product"."size_class" is null and "__new_product"."colour" is null)),
	CONSTRAINT "product_cut_pitch" CHECK("__new_product"."cut_pitch_mm" is null or "__new_product"."cut_pitch_mm" > 0),
	CONSTRAINT "product_web_width" CHECK("__new_product"."web_width_mm" is null or "__new_product"."web_width_mm" > 0),
	CONSTRAINT "product_finished_width" CHECK("__new_product"."finished_width_mm" is null or "__new_product"."finished_width_mm" > 0),
	CONSTRAINT "product_lanes_at_least_one" CHECK("__new_product"."web_width_mm" is null or "__new_product"."finished_width_mm" is null or "__new_product"."web_width_mm" / "__new_product"."finished_width_mm" >= 1),
	CONSTRAINT "product_dimensions" CHECK(("__new_product"."length_mm" is null or "__new_product"."length_mm" > 0) and ("__new_product"."width_mm" is null or "__new_product"."width_mm" > 0) and ("__new_product"."thickness_mic" is null or "__new_product"."thickness_mic" > 0) and ("__new_product"."bottom_gusset_mm" is null or "__new_product"."bottom_gusset_mm" > 0) and ("__new_product"."side_gusset_mm" is null or "__new_product"."side_gusset_mm" > 0)),
	CONSTRAINT "product_selling_price" CHECK("__new_product"."selling_price" is null or "__new_product"."selling_price" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_product`("id", "code", "name", "name_key", "product_group", "print_type", "pouch_style", "seal_type", "closure", "features", "handle_type", "cut_pitch_mm", "web_width_mm", "finished_width_mm", "length_mm", "width_mm", "thickness_mic", "bottom_gusset_mm", "side_gusset_mm", "size_class", "colour", "material_spec", "selling_price", "silk_print_price", "customer_id", "pending_plate_fee", "status", "created_at", "updated_at", "full_name") SELECT "id", "code", "name", "name_key", "product_group", "print_type", "pouch_style", "seal_type", "closure", "features", "handle_type", "cut_pitch_mm", "web_width_mm", "finished_width_mm", "length_mm", "width_mm", "thickness_mic", "bottom_gusset_mm", "side_gusset_mm", "size_class", "colour", "material_spec", "selling_price", "silk_print_price", "customer_id", "pending_plate_fee", "status", "created_at", "updated_at", "full_name" FROM `product`;
--> statement-breakpoint
DROP TABLE `product`;
--> statement-breakpoint
ALTER TABLE `__new_product` RENAME TO `product`;
--> statement-breakpoint
CREATE UNIQUE INDEX `product_code_unique` ON `product` (`code`);
--> statement-breakpoint
CREATE INDEX `product_group_colour` ON `product` (`product_group`,`colour`);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_name_key_unique` ON `product` (`name_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_stock_unique` ON `product` (`product_group`,`size_class`,`colour`) WHERE "product"."product_group" = 'tui_ngcs';
--> statement-breakpoint
CREATE INDEX `product_customer` ON `product` (`customer_id`);
