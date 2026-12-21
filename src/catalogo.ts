// Lectura del catálogo en D1 (SSD §7).

import { type PrecioBase } from "./precio";

export interface Producto extends PrecioBase {
	id: number;
	slug: string;
	name: string;
	category_slug: string;
	category_name: string;
	kind: string | null;
	capacity_l: number | null;
	motor: string | null;
	sku: string | null;
	short_desc: string;
	visible: number;
	sold_out: number;
	featured: number;
	sort: number;
	updated_at: string;
	updated_by: string;
}

export interface Especificacion {
	k: string;
	v: string;
}

const SELECT = `SELECT p.id, p.slug, p.name, c.slug AS category_slug, c.name AS category_name, p.kind, p.capacity_l,
  p.motor, p.sku, p.short_desc, p.price_clp, p.sale_price_clp, p.sale_from, p.sale_to, p.visible, p.sold_out,
  p.featured, p.sort, p.updated_at, p.updated_by
  FROM products p JOIN categories c ON c.id = p.category_id`;

export async function listarProductos(db: D1Database): Promise<Producto[]> {
	const { results } = await db.prepare(`${SELECT} ORDER BY c.sort, p.sort, p.id`).all<Producto>();
	return results;
}

export async function obtenerProducto(db: D1Database, slug: string): Promise<Producto | null> {
	return db.prepare(`${SELECT} WHERE p.slug = ?`).bind(slug).first<Producto>();
}

export async function especificaciones(db: D1Database, productoId: number): Promise<Especificacion[]> {
	const { results } = await db
		.prepare("SELECT k, v FROM product_specs WHERE product_id = ? ORDER BY sort, k")
		.bind(productoId)
		.all<Especificacion>();
	return results;
}
