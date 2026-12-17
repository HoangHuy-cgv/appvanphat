ALTER TABLE material ADD COLUMN is_offcut integer NOT NULL DEFAULT 0 CHECK (is_offcut IN (0, 1));
