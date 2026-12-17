CREATE TABLE pouch_material_prep (
  sales_order_line_id TEXT NOT NULL REFERENCES sales_order_line(id) ON DELETE CASCADE,
  track TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  width_mm INTEGER,
  purchase_order_id TEXT REFERENCES purchase_order(id),
  PRIMARY KEY (sales_order_line_id, track),
  CONSTRAINT pouch_material_prep_status_allowed CHECK (
    (track = 'printedFilm' AND status IN ('pending', 'ordered', 'ready')) OR
    (track = 'plainFilmSlitting' AND status IN ('pending', 'planned', 'ready')) OR
    (track = 'bottomFilm' AND status IN ('pending', 'reserved', 'ready'))
  ),
  CONSTRAINT pouch_material_prep_printed_details CHECK (
    (width_mm IS NULL OR (track = 'printedFilm' AND width_mm > 0)) AND
    (purchase_order_id IS NULL OR track = 'printedFilm')
  )
);--> statement-breakpoint
CREATE INDEX pouch_material_prep_purchase_order ON pouch_material_prep(purchase_order_id);
