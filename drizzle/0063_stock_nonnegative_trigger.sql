CREATE TRIGGER `stock_ledger_entry_nonnegative` BEFORE INSERT ON `stock_ledger_entry`
WHEN NEW.`quantity_micros` < 0 AND (
  SELECT COALESCE(SUM(`quantity_micros`), 0) FROM `stock_ledger_entry`
  WHERE `warehouse` IS NEW.`warehouse`
    AND `material_id` IS NEW.`material_id`
    AND `product_id` IS NEW.`product_id`
) + NEW.`quantity_micros` < 0
BEGIN SELECT RAISE(ABORT, 'stock_nonnegative'); END;
