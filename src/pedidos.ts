// Pedidos en D1 (SSD §7): creación, cambio de estado por Flow y gestión desde el mantenedor (RA-04).

export const ESTADOS = ["pendiente_pago", "pagado", "rechazado", "anulado", "despachado", "entregado"] as const;
export type EstadoPedido = (typeof ESTADOS)[number];

export interface Comprador {
	nombre: string;
	rut: string;
	email: string;
	telefono: string;
	direccion: string;
}

export interface Linea {
	id: number;
	slug: string;
	nombre: string;
	precio: number;
	cantidad: number;
}

export interface Pedido {
	id: number;
	commerce_order: string;
	flow_token: string | null;
	flow_order: number | null;
	status: EstadoPedido;
	review: string | null;
	rut: string;
	name: string;
	email: string;
	phone: string;
	address: string;
	shipping_mode: string;
	shipping_clp: number;
	subtotal_clp: number;
	total_clp: number;
	created_at: string;
	paid_at: string | null;
}

export interface Item {
	slug: string;
	name: string;
	unit_price_clp: number;
	qty: number;
}

// Sin I, L, O, U, 0 ni 1: se dicta por teléfono sin confusiones.
const LETRAS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Número de pedido: CVM-261228-7KQ2MX (fecha UTC y 6 caracteres al azar). */
export function numeroPedido(ahora: Date): string {
	let azar = "";
	while (azar.length < 6) {
		// Se descartan los bytes que harían unas letras más probables que otras.
		for (const b of crypto.getRandomValues(new Uint8Array(12))) {
			if (b < 256 - (256 % LETRAS.length) && azar.length < 6) azar += LETRAS[b % LETRAS.length];
		}
	}
	return `CVM-${ahora.toISOString().slice(2, 10).replace(/-/g, "")}-${azar}`;
}

export async function crearPedido(db: D1Database, c: Comprador, lineas: Linea[], subtotal: number, despacho: number): Promise<string> {
	const ahora = new Date();
	const numero = numeroPedido(ahora);
	await db.batch([
		db
			.prepare(
				`INSERT INTO orders (commerce_order, status, rut, name, email, phone, address, shipping_clp, subtotal_clp, total_clp, created_at)
         VALUES (?, 'pendiente_pago', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(numero, c.rut, c.nombre, c.email, c.telefono, c.direccion, despacho, subtotal, subtotal + despacho, ahora.toISOString()),
		...lineas.map((l) =>
			db
				.prepare(
					`INSERT INTO order_items (order_id, product_id, slug, name, unit_price_clp, qty)
           VALUES ((SELECT id FROM orders WHERE commerce_order = ?), ?, ?, ?, ?, ?)`,
				)
				.bind(numero, l.id, l.slug, l.nombre, l.precio, l.cantidad),
		),
	]);
	return numero;
}

export async function guardarPago(db: D1Database, numero: string, token: string, orden: number | null): Promise<void> {
	await db.prepare("UPDATE orders SET flow_token = ?, flow_order = ? WHERE commerce_order = ?").bind(token, orden, numero).run();
}

export function pedidoPorToken(db: D1Database, token: string): Promise<Pedido | null> {
	return db.prepare("SELECT * FROM orders WHERE flow_token = ?").bind(token).first<Pedido>();
}

export function pedidoPorNumero(db: D1Database, numero: string): Promise<Pedido | null> {
	return db.prepare("SELECT * FROM orders WHERE commerce_order = ?").bind(numero).first<Pedido>();
}

export async function itemsDe(db: D1Database, id: number): Promise<Item[]> {
	const { results } = await db
		.prepare("SELECT slug, name, unit_price_clp, qty FROM order_items WHERE order_id = ? ORDER BY id")
		.bind(id)
		.all<Item>();
	return results;
}

/**
 * Cambia el estado solo si el actual está en `desde`, con su registro de auditoría en la misma transacción.
 * Devuelve true a una sola de las llamadas simultáneas: de eso depende no avisar dos veces el mismo pago.
 */
export async function cambiarEstado(
	db: D1Database,
	numero: string,
	desde: readonly EstadoPedido[],
	hacia: EstadoPedido,
	actor: string,
): Promise<boolean> {
	const ahora = new Date().toISOString();
	const marcas = desde.map(() => "?").join(", ");
	const [, cambio] = await db.batch([
		db
			.prepare(
				`INSERT INTO audit_log (at, actor, entity, entity_id, field, old_value, new_value)
         SELECT ?, ?, 'order', commerce_order, 'status', status, ? FROM orders WHERE commerce_order = ? AND status IN (${marcas})`,
			)
			.bind(ahora, actor, hacia, numero, ...desde),
		db
			.prepare(
				`UPDATE orders SET status = ?${hacia === "pagado" ? ", paid_at = COALESCE(paid_at, ?), review = NULL" : ""}
         WHERE commerce_order = ? AND status IN (${marcas})`,
			)
			.bind(hacia, ...(hacia === "pagado" ? [ahora] : []), numero, ...desde),
	]);
	return cambio.meta.changes === 1;
}

/** Deja el pedido en revisión sin cambiar su estado (SSD §9.1: monto distinto al del pedido). */
export async function marcarRevision(db: D1Database, p: Pedido, motivo: string, actor: string): Promise<void> {
	if (p.review === motivo) return;
	await db.batch([
		db.prepare("UPDATE orders SET review = ? WHERE id = ?").bind(motivo, p.id),
		db
			.prepare(
				"INSERT INTO audit_log (at, actor, entity, entity_id, field, old_value, new_value) VALUES (?, ?, 'order', ?, 'review', ?, ?)",
			)
			.bind(new Date().toISOString(), actor, p.commerce_order, p.review, motivo),
	]);
}

/** Cambios que puede hacer un administrador. "pagado" solo como corrección de un despacho: el pago lo confirma Flow. */
export const TRANSICIONES: Record<EstadoPedido, readonly EstadoPedido[]> = {
	pendiente_pago: ["anulado"],
	rechazado: ["anulado"],
	anulado: [],
	pagado: ["despachado", "anulado"],
	despachado: ["entregado", "pagado"],
	entregado: ["despachado"],
};

/** Pedidos que se pueden consultar en Flow: sin pago registrado y con una orden creada allá. */
export function esConsultable(p: Pedido): boolean {
	return p.flow_token !== null && ["pendiente_pago", "rechazado", "anulado"].includes(p.status);
}

export async function listarPedidos(db: D1Database, estado: EstadoPedido | null, limite = 200): Promise<Pedido[]> {
	const { results } = await db
		.prepare(`SELECT * FROM orders ${estado ? "WHERE status = ?" : ""} ORDER BY id DESC LIMIT ?`)
		.bind(...(estado ? [estado] : []), limite)
		.all<Pedido>();
	return results;
}

export function vistaPedido(p: Pedido) {
	return {
		numero: p.commerce_order,
		estado: p.status,
		revision: p.review,
		nombre: p.name,
		rut: p.rut,
		email: p.email,
		telefono: p.phone,
		direccion: p.address,
		despacho: { modo: p.shipping_mode, monto: p.shipping_clp },
		subtotal: p.subtotal_clp,
		total: p.total_clp,
		orden_flow: p.flow_order,
		creado: p.created_at,
		pagado: p.paid_at,
		siguientes: TRANSICIONES[p.status],
		consultable: esConsultable(p),
	};
}
