-- Etapa 5: pedidos de la tienda (SSD §7 y §9.1). Los montos y nombres se copian al comprar:
-- cambiar o borrar un producto después no altera los pedidos ya hechos.

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  commerce_order TEXT UNIQUE NOT NULL,  -- número de pedido que ven el comprador, Corvimet y Flow
  flow_token TEXT UNIQUE,
  flow_order INTEGER,
  status TEXT NOT NULL CHECK (status IN ('pendiente_pago', 'pagado', 'rechazado', 'anulado', 'despachado', 'entregado')),
  review TEXT,                          -- motivo de revisión (por ejemplo, Flow informó otro monto); null = sin problemas
  rut TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  shipping_mode TEXT NOT NULL DEFAULT 'coordinar',
  shipping_clp INTEGER NOT NULL DEFAULT 0 CHECK (shipping_clp >= 0),
  subtotal_clp INTEGER NOT NULL CHECK (subtotal_clp > 0),
  total_clp INTEGER NOT NULL CHECK (total_clp = subtotal_clp + shipping_clp),
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX orders_status ON orders (status, id DESC);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  unit_price_clp INTEGER NOT NULL CHECK (unit_price_clp > 0),
  qty INTEGER NOT NULL CHECK (qty > 0)
);
CREATE INDEX order_items_order ON order_items (order_id);
