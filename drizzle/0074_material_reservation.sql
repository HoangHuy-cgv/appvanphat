CREATE TABLE material_reservation (
  sales_order_line_id TEXT NOT NULL REFERENCES sales_order_line(id) ON DELETE CASCADE,
  material_id TEXT NOT NULL,
  quantity_micros INTEGER NOT NULL CONSTRAINT material_reservation_quantity_positive CHECK (quantity_micros > 0),
  PRIMARY KEY (sales_order_line_id, material_id)
);--> statement-breakpoint
CREATE INDEX material_reservation_material ON material_reservation(material_id);--> statement-breakpoint
CREATE TRIGGER material_reservation_cancel_order
AFTER UPDATE OF state ON sales_order
WHEN NEW.state = 'cancel'
BEGIN
  DELETE FROM material_reservation WHERE sales_order_line_id IN (
    SELECT id FROM sales_order_line WHERE order_id = NEW.id
  );
END;--> statement-breakpoint
CREATE TRIGGER material_reservation_edit_line
AFTER UPDATE OF product_id, quantity_micros, route ON sales_order_line
WHEN OLD.product_id IS NOT NEW.product_id OR OLD.quantity_micros IS NOT NEW.quantity_micros
  OR OLD.route IS NOT NEW.route
BEGIN
  DELETE FROM material_reservation WHERE sales_order_line_id = NEW.id;
END;--> statement-breakpoint
CREATE TRIGGER stock_ledger_entry_preserve_reservations
BEFORE INSERT ON stock_ledger_entry
WHEN NEW.quantity_micros < 0 AND NEW.warehouse = 'van_phat'
  AND NEW.product_id IS NULL AND NEW.material_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM material_reservation WHERE material_id = NEW.material_id)
  AND (
    SELECT coalesce(sum(quantity_micros), 0) FROM stock_ledger_entry
    WHERE warehouse = NEW.warehouse AND product_id IS NULL AND material_id = NEW.material_id
  ) + NEW.quantity_micros < (
    SELECT sum(quantity_micros) FROM material_reservation WHERE material_id = NEW.material_id
  )
BEGIN SELECT RAISE(ABORT, 'stock_nonnegative'); END;
--> statement-breakpoint
CREATE TRIGGER offset_pouch_prep_gate
BEFORE UPDATE OF output_micros, done_at, claimed_at ON work_order_stage
WHEN (NEW.output_micros > OLD.output_micros
    OR (NEW.done_at IS NOT NULL AND NEW.done_at IS NOT OLD.done_at)
    OR (NEW.claimed_at IS NOT NULL AND NEW.claimed_at IS NOT OLD.claimed_at))
  AND NEW.stage IN ('laminate', 'cut')
  AND EXISTS (
    SELECT 1 FROM work_order w WHERE w.id = NEW.work_order_id
      AND w.product_group = 'laminated_pouch' AND w.print_type = 'offset'
      AND w.route = 'in_house' AND w.sales_order_line_id IS NOT NULL
  )
BEGIN
  SELECT CASE
    WHEN NEW.stage = 'laminate' AND (
      SELECT count(*) FROM pouch_material_prep p JOIN work_order w
        ON w.sales_order_line_id = p.sales_order_line_id
      WHERE w.id = NEW.work_order_id AND p.status = 'ready'
        AND p.track IN ('printedFilm', 'plainFilmSlitting')
    ) <> 2 THEN RAISE(ABORT, 'pouch_body_not_ready')
    WHEN NEW.stage = 'cut' AND EXISTS (
      SELECT 1 FROM work_order_stage s
      WHERE s.work_order_id = NEW.work_order_id AND s.stage = 'laminate' AND s.done_at IS NULL
    ) THEN RAISE(ABORT, 'pouch_lamination_not_done')
    WHEN NEW.stage = 'cut' AND NOT EXISTS (
      SELECT 1 FROM pouch_material_prep p JOIN work_order w
        ON w.sales_order_line_id = p.sales_order_line_id
      WHERE w.id = NEW.work_order_id AND p.status = 'ready' AND p.track = 'bottomFilm'
    ) THEN RAISE(ABORT, 'pouch_bottom_not_ready')
  END;
END;
