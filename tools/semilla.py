"""Genera migrations/0002_semilla.sql (carga inicial de D1) desde config/catalogo.json.

Se ejecutó una vez para crear la migración; las migraciones aplicadas no se editan.
Uso: python tools/semilla.py
"""
import json, os

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FECHA = "2026-12-21T00:00:00.000Z"


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, int):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


with open(os.path.join(REPO, "config", "catalogo.json"), encoding="utf-8") as f:
    cat = json.load(f)

filas = ["-- Carga inicial generada por tools/semilla.py desde config/catalogo.json (2026-12-21).", ""]
ids = {}
for i, c in enumerate(cat["categorias"], 1):
    ids[c["slug"]] = i
    filas.append(f"INSERT INTO categories (id, slug, name, sort) VALUES ({i}, {q(c['slug'])}, {q(c['nombre'])}, {i});")
filas.append("")
for i, p in enumerate(cat["productos"], 1):
    valores = [i, p["slug"], p["nombre"], ids[p["categoria"]], p["tipo"], p["capacidad"] or None,
               p["motor"] or None, p.get("sku") or None, p["descripcion"], p["imagen"], p["precio"],
               bool(p.get("destacado")), i, FECHA, "carga-inicial"]
    filas.append("INSERT INTO products (id, slug, name, category_id, kind, capacity_l, motor, sku, short_desc, "
                 "image_base, price_clp, featured, sort, updated_at, updated_by) VALUES ("
                 + ", ".join(q(v) for v in valores) + ");")

with open(os.path.join(REPO, "migrations", "0002_semilla.sql"), "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(filas) + "\n")
print(f"0002_semilla.sql: {len(cat['categorias'])} categorías, {len(cat['productos'])} productos")
