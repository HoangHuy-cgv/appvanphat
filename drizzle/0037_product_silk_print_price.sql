ALTER TABLE `product` ADD `silk_print_price` integer CONSTRAINT "product_silk_print_price" CHECK("silk_print_price" is null or ("silk_print_price" >= 0 and "product_group" = 'tui_ngcs'));
--> statement-breakpoint
UPDATE `product` SET `silk_print_price` = CASE `size_class` WHEN 'small' THEN 800 WHEN 'medium' THEN 900 WHEN 'large' THEN 1000 END WHERE `product_group` = 'tui_ngcs' AND `size_class` IN ('small', 'medium', 'large');
