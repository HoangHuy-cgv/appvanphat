-- Strict invoice_number requirement for invoiced=true (Phase 2C).
-- Sếp decision 2026-12-13: an invoiced record strictly requires a non-empty
-- invoice_number; invoiced=true with NULL/empty/whitespace-only number is
-- invalid. Clearing invoice_number reverts to uninvoiced.
-- Pre-launch cleanup: reset any existing invalid rows to uninvoiced, then
-- enforce the invariant with triggers (SQLite/D1 cannot ADD CHECK inline).
UPDATE `sales_order` SET `invoiced` = 0, `invoice_number` = NULL WHERE `invoiced` = 1 AND (`invoice_number` IS NULL OR trim(`invoice_number`) = '');
--> statement-breakpoint
UPDATE `purchase_order` SET `invoiced` = 0, `invoice_number` = NULL WHERE `invoiced` = 1 AND (`invoice_number` IS NULL OR trim(`invoice_number`) = '');
--> statement-breakpoint
UPDATE `print_job` SET `invoiced` = 0, `invoice_number` = NULL WHERE `invoiced` = 1 AND (`invoice_number` IS NULL OR trim(`invoice_number`) = '');
--> statement-breakpoint
UPDATE `blowing_film_sale` SET `invoiced` = 0, `invoice_number` = NULL WHERE `invoiced` = 1 AND (`invoice_number` IS NULL OR trim(`invoice_number`) = '');
--> statement-breakpoint
CREATE TRIGGER `sales_order_strict_invoice_insert` BEFORE INSERT ON `sales_order`
WHEN NEW.`invoiced` = 1 AND (NEW.`invoice_number` IS NULL OR trim(NEW.`invoice_number`) = '')
BEGIN SELECT RAISE(ABORT, 'invalid_invoice_state'); END;
--> statement-breakpoint
CREATE TRIGGER `sales_order_strict_invoice_update` BEFORE UPDATE OF `invoiced`, `invoice_number` ON `sales_order`
WHEN NEW.`invoiced` = 1 AND (NEW.`invoice_number` IS NULL OR trim(NEW.`invoice_number`) = '')
BEGIN SELECT RAISE(ABORT, 'invalid_invoice_state'); END;
--> statement-breakpoint
CREATE TRIGGER `purchase_order_strict_invoice_insert` BEFORE INSERT ON `purchase_order`
WHEN NEW.`invoiced` = 1 AND (NEW.`invoice_number` IS NULL OR trim(NEW.`invoice_number`) = '')
BEGIN SELECT RAISE(ABORT, 'invalid_invoice_state'); END;
--> statement-breakpoint
CREATE TRIGGER `purchase_order_strict_invoice_update` BEFORE UPDATE OF `invoiced`, `invoice_number` ON `purchase_order`
WHEN NEW.`invoiced` = 1 AND (NEW.`invoice_number` IS NULL OR trim(NEW.`invoice_number`) = '')
BEGIN SELECT RAISE(ABORT, 'invalid_invoice_state'); END;
--> statement-breakpoint
CREATE TRIGGER `print_job_strict_invoice_insert` BEFORE INSERT ON `print_job`
WHEN NEW.`invoiced` = 1 AND (NEW.`invoice_number` IS NULL OR trim(NEW.`invoice_number`) = '')
BEGIN SELECT RAISE(ABORT, 'invalid_invoice_state'); END;
--> statement-breakpoint
CREATE TRIGGER `print_job_strict_invoice_update` BEFORE UPDATE OF `invoiced`, `invoice_number` ON `print_job`
WHEN NEW.`invoiced` = 1 AND (NEW.`invoice_number` IS NULL OR trim(NEW.`invoice_number`) = '')
BEGIN SELECT RAISE(ABORT, 'invalid_invoice_state'); END;
--> statement-breakpoint
CREATE TRIGGER `blowing_film_sale_strict_invoice_insert` BEFORE INSERT ON `blowing_film_sale`
WHEN NEW.`invoiced` = 1 AND (NEW.`invoice_number` IS NULL OR trim(NEW.`invoice_number`) = '')
BEGIN SELECT RAISE(ABORT, 'invalid_invoice_state'); END;
--> statement-breakpoint
CREATE TRIGGER `blowing_film_sale_strict_invoice_update` BEFORE UPDATE OF `invoiced`, `invoice_number` ON `blowing_film_sale`
WHEN NEW.`invoiced` = 1 AND (NEW.`invoice_number` IS NULL OR trim(NEW.`invoice_number`) = '')
BEGIN SELECT RAISE(ABORT, 'invalid_invoice_state'); END;
