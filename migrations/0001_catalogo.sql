-- Etapa 4: catálogo, ficha técnica, auditoría, redirecciones y configuración (SSD §7).
-- Las migraciones aplicadas no se editan: cualquier cambio va en una migración nueva.

CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  kind TEXT,                        -- tipo: Betonera, Hormigonera, Molde…
  capacity_l INTEGER,
  motor TEXT CHECK (motor IN ('electrico', 'bencinero')),
  sku TEXT,
  short_desc TEXT NOT NULL DEFAULT '',
  image_base TEXT,                  -- ruta de la foto principal sin extensión (fotos a R2 en una etapa siguiente)
  price_clp INTEGER NOT NULL CHECK (price_clp >= 0),
  sale_price_clp INTEGER CHECK (sale_price_clp >= 0),
  sale_from TEXT,                   -- instante UTC en ISO 8601 (se edita en hora de Chile)
  sale_to TEXT,
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
  sold_out INTEGER NOT NULL DEFAULT 0 CHECK (sold_out IN (0, 1)),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);

CREATE TABLE product_specs (
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  k TEXT NOT NULL,
  v TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, k)
);

CREATE TABLE product_images (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  alt TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  is_main INTEGER NOT NULL DEFAULT 0 CHECK (is_main IN (0, 1))
);

-- Bitácora de auditoría (RA-05): solo se agregan filas.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT
);
CREATE INDEX audit_log_at ON audit_log (at DESC);
CREATE TRIGGER audit_log_sin_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log es de solo agregar'); END;
CREATE TRIGGER audit_log_sin_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log es de solo agregar'); END;

CREATE TABLE redirects (
  from_path TEXT PRIMARY KEY,
  to_path TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE settings (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
