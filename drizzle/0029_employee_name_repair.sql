UPDATE `employee` SET `name` = `full_name` WHERE trim(`name`) = '' AND `full_name` IS NOT NULL AND trim(`full_name`) <> '';--> statement-breakpoint
UPDATE "user" SET "name" = (SELECT "employee"."name" FROM "employee" WHERE "employee"."user_id" = "user"."id") WHERE "user"."id" IN (SELECT "user_id" FROM "employee" WHERE "employee"."name" <> '');
