-- Dirección antigua de WordPress. /producto/* lo atiende el Worker, que no pasa por _redirects:
-- sin esta fila, /producto/wea/ daba 404. Si después se renombra el producto, el mantenedor la actualiza.
INSERT OR IGNORE INTO redirects (from_path, to_path, created_at)
VALUES ('/producto/wea/', '/producto/betonera-130l-electrica/', '2026-12-28T00:00:00.000Z');
