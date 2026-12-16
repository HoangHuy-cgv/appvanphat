CREATE TABLE `import_marker` (
	`id` integer PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`imported_at` integer NOT NULL,
	CONSTRAINT `import_marker_single` CHECK (`id` = 1)
);
