-- Etapa 4: fotos subidas desde el mantenedor a R2 (RA-08).
-- r2_key es la base del nombre: cada tamaño se guarda como <r2_key>-<ancho>.<ext>.
ALTER TABLE product_images ADD COLUMN ext TEXT NOT NULL DEFAULT 'webp' CHECK (ext IN ('webp', 'jpg'));
ALTER TABLE product_images ADD COLUMN widths TEXT NOT NULL DEFAULT '';   -- anchos publicados, p. ej. "480,768,1200"
ALTER TABLE product_images ADD COLUMN width INTEGER NOT NULL DEFAULT 0;  -- tamaño del mayor
ALTER TABLE product_images ADD COLUMN height INTEGER NOT NULL DEFAULT 0;
ALTER TABLE product_images ADD COLUMN created_at TEXT;
ALTER TABLE product_images ADD COLUMN created_by TEXT;
CREATE UNIQUE INDEX product_images_r2_key ON product_images (r2_key);
CREATE INDEX product_images_producto ON product_images (product_id, sort);
