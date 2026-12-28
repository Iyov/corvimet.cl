// API del mantenedor (/api/admin/*, RA-01, RA-02, RA-05; SSD §8 y §10.2).
// Orden: Access (JWT) → Origin y tipo en las escrituras → validación → cambios + auditoría en un solo batch.

import { type Admin, validarAccess } from "./access";
import { json } from "./cabeceras";
import { type Categoria, especificaciones, listarCategorias, listarProductos, obtenerProducto, type Producto } from "./catalogo";
import type { Entorno } from "./entorno";
import { borrarFoto, editarFoto, fotosDe, subirFoto, vistaFoto } from "./fotos";
import { ErrorFlow } from "./flow";
import {
	cambiarEstado,
	esConsultable,
	ESTADOS,
	type EstadoPedido,
	itemsDe,
	listarPedidos,
	pedidoPorNumero,
	TRANSICIONES,
	vistaPedido,
} from "./pedidos";
import { normalizar } from "./plantillas";
import { chileAUtc, precioVigente, utcAChile } from "./precio";
import { sincronizarPago } from "./tienda";

const TAMANO_MAXIMO = 32 * 1024;
const PRECIO_MAXIMO = 100_000_000;
const CAPACIDAD_MAXIMA = 100_000;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RUTA_PRODUCTO = /^\/api\/admin\/productos\/([a-z0-9-]{1,80})$/;
const RUTA_PEDIDO = /^\/api\/admin\/pedidos\/([A-Z0-9-]{1,30})(\/consultar)?$/;
const RUTA_FOTOS = /^\/api\/admin\/productos\/([a-z0-9-]{1,80})\/fotos(?:\/(\d{1,9}))?$/;

function vista(p: Producto) {
	const v = precioVigente(p);
	return {
		slug: p.slug,
		nombre: p.name,
		categoria: p.category_name,
		categoria_slug: p.category_slug,
		tipo: p.kind,
		capacidad: p.capacity_l,
		motor: p.motor,
		sku: p.sku,
		destacado: p.featured === 1,
		precio: p.price_clp,
		oferta: {
			precio: p.sale_price_clp,
			desde: p.sale_from ? utcAChile(p.sale_from) : null,
			hasta: p.sale_to ? utcAChile(p.sale_to) : null,
		},
		vigente: { precio: v.precio, oferta: v.oferta },
		visible: p.visible === 1,
		agotado: p.sold_out === 1,
		descripcion: p.short_desc,
		actualizado: { en: p.updated_at, por: p.updated_by },
	};
}

type Cambios = {
	name?: string;
	slug?: string;
	category_id?: number;
	kind?: string | null;
	capacity_l?: number | null;
	motor?: string | null;
	sku?: string | null;
	featured?: number;
	price_clp?: number;
	sale_price_clp?: number | null;
	sale_from?: string | null;
	sale_to?: string | null;
	visible?: number;
	sold_out?: number;
	short_desc?: string;
	specs?: { k: string; v: string }[];
};

export type ErroresAdmin = Record<string, string>;

/** Producto vacío: base para validar uno nuevo con las mismas reglas que una edición. */
const NUEVO: Producto = {
	id: 0,
	slug: "",
	name: "",
	category_id: 0,
	category_slug: "",
	category_name: "",
	kind: null,
	capacity_l: null,
	motor: null,
	sku: null,
	short_desc: "",
	image_base: null,
	price_clp: 0,
	sale_price_clp: null,
	sale_from: null,
	sale_to: null,
	visible: 0,
	sold_out: 0,
	featured: 0,
	sort: 0,
	updated_at: "",
	updated_by: "",
};

function entero(v: unknown, maximo = PRECIO_MAXIMO): number | null {
	return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= maximo ? v : null;
}

function textoLimpio(v: unknown, min: number, max: number): string | null {
	if (typeof v !== "string") return null;
	const t = v.trim().replace(/\r\n?/g, "\n");
	return t.length >= min && t.length <= max && !CONTROL.test(t) ? t : null;
}

function unaLinea(v: unknown, min: number, max: number): string | null {
	const t = textoLimpio(v, min, max);
	return t === null || t.includes("\n") ? null : t;
}

const vacio = (v: unknown) => v === null || v === undefined || v === "";

/** Dirección a partir del nombre: "Betonera 300L eléctrica" → "betonera-300l-electrica". */
export function slugDesde(nombre: string): string {
	return normalizar(nombre)
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 80)
		.replace(/-+$/, "");
}

const CONOCIDOS = [
	"nombre",
	"slug",
	"categoria",
	"tipo",
	"capacidad",
	"motor",
	"sku",
	"destacado",
	"precio",
	"oferta",
	"visible",
	"agotado",
	"descripcion",
	"especificaciones",
];

/** Valida el cuerpo del PATCH contra el producto actual. Devuelve los cambios normalizados o los errores. */
export function validarCambios(
	cuerpo: unknown,
	actual: Producto,
	categorias: Categoria[] = [],
): { cambios: Cambios; errores: ErroresAdmin } {
	const errores: ErroresAdmin = {};
	const cambios: Cambios = {};
	if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) {
		return { cambios, errores: { cuerpo: "Se esperaba un objeto JSON." } };
	}
	const c = cuerpo as Record<string, unknown>;
	for (const k of Object.keys(c)) if (!CONOCIDOS.includes(k)) errores[k] = "Campo desconocido.";

	if ("nombre" in c) {
		const t = unaLinea(c.nombre, 3, 120);
		if (t === null) errores.nombre = "El nombre debe tener entre 3 y 120 caracteres, en una línea.";
		else cambios.name = t;
	}
	if ("slug" in c) {
		const s = typeof c.slug === "string" ? c.slug.trim() : "";
		if (s.length < 3 || s.length > 80 || !SLUG.test(s)) {
			errores.slug = "La dirección usa minúsculas, números y guiones (de 3 a 80), como betonera-300l-electrica.";
		} else cambios.slug = s;
	}
	if ("categoria" in c) {
		const cat = categorias.find((x) => x.slug === c.categoria);
		if (!cat) errores.categoria = "Elige una categoría.";
		else cambios.category_id = cat.id;
	}
	if ("tipo" in c) {
		const t = vacio(c.tipo) ? null : unaLinea(c.tipo, 1, 40);
		if (!vacio(c.tipo) && t === null) errores.tipo = "El tipo tiene hasta 40 caracteres (por ejemplo: Betonera).";
		else cambios.kind = t;
	}
	if ("capacidad" in c) {
		const n = vacio(c.capacidad) ? null : entero(c.capacidad, CAPACIDAD_MAXIMA);
		if (!vacio(c.capacidad) && (n === null || n === 0)) errores.capacidad = "La capacidad es un número entero de litros.";
		else cambios.capacity_l = n;
	}
	if ("motor" in c) {
		if (vacio(c.motor)) cambios.motor = null;
		else if (c.motor === "electrico" || c.motor === "bencinero") cambios.motor = c.motor;
		else errores.motor = "El motor es eléctrico, bencinero o ninguno.";
	}
	if ("sku" in c) {
		const t = vacio(c.sku) ? null : unaLinea(c.sku, 1, 40);
		if (!vacio(c.sku) && t === null) errores.sku = "El código tiene hasta 40 caracteres.";
		else cambios.sku = t;
	}

	if ("precio" in c) {
		const n = entero(c.precio);
		if (n === null || n === 0) errores.precio = "El precio debe ser un número entero mayor que 0.";
		else cambios.price_clp = n;
	}
	const precioNormal = cambios.price_clp ?? actual.price_clp;

	if ("oferta" in c) {
		const o = c.oferta;
		if (o === null) {
			cambios.sale_price_clp = null;
			cambios.sale_from = null;
			cambios.sale_to = null;
		} else if (typeof o !== "object" || Array.isArray(o)) {
			errores.oferta = "La oferta debe ser un objeto o null.";
		} else {
			const of = o as Record<string, unknown>;
			const precio = entero(of.precio);
			const desde = vacio(of.desde) ? null : chileAUtc(String(of.desde));
			const hasta = vacio(of.hasta) ? null : chileAUtc(String(of.hasta));
			if (precio === null || precio === 0) errores["oferta.precio"] = "Escribe el precio de oferta.";
			else if (precio >= precioNormal) errores["oferta.precio"] = "La oferta debe ser menor que el precio normal.";
			if (!vacio(of.desde) && desde === null) errores["oferta.desde"] = "Fecha de inicio no válida.";
			if (!vacio(of.hasta) && hasta === null) errores["oferta.hasta"] = "Fecha de término no válida.";
			if (desde && hasta && Date.parse(desde) >= Date.parse(hasta)) {
				errores["oferta.hasta"] = "El término debe ser posterior al inicio.";
			}
			cambios.sale_price_clp = precio;
			cambios.sale_from = desde;
			cambios.sale_to = hasta;
		}
	} else if (cambios.price_clp !== undefined && actual.sale_price_clp !== null && actual.sale_price_clp >= precioNormal) {
		errores.precio = "El precio normal quedaría igual o menor que la oferta: cambia o quita la oferta.";
	}

	for (const [campo, columna] of [
		["visible", "visible"],
		["agotado", "sold_out"],
		["destacado", "featured"],
	] as const) {
		if (campo in c) {
			if (typeof c[campo] !== "boolean") errores[campo] = "Debe ser verdadero o falso.";
			else cambios[columna] = c[campo] ? 1 : 0;
		}
	}

	if ("descripcion" in c) {
		const t = textoLimpio(c.descripcion, 10, 1000);
		if (t === null) errores.descripcion = "La descripción debe tener entre 10 y 1.000 caracteres.";
		else cambios.short_desc = t;
	}

	if ("especificaciones" in c) {
		const lista = c.especificaciones;
		if (!Array.isArray(lista) || lista.length > 30) {
			errores.especificaciones = "Hasta 30 filas de ficha técnica.";
		} else {
			const specs: { k: string; v: string }[] = [];
			const vistas = new Set<string>();
			lista.forEach((fila, i) => {
				const f = (fila ?? {}) as Record<string, unknown>;
				const k = unaLinea(f.k, 1, 60);
				const v = unaLinea(f.v, 1, 200);
				if (k === null || v === null) {
					errores[`especificaciones.${i}`] = "Cada fila necesita nombre (hasta 60) y valor (hasta 200), en una línea.";
				} else if (vistas.has(k.toLowerCase())) {
					errores[`especificaciones.${i}`] = `"${k}" está repetido.`;
				} else {
					vistas.add(k.toLowerCase());
					specs.push({ k, v });
				}
			});
			cambios.specs = specs;
		}
	}
	return { cambios, errores };
}

/** Valida un producto nuevo: nombre, categoría, precio y descripción son obligatorios; la dirección sale del nombre. */
export function validarNuevo(cuerpo: unknown, categorias: Categoria[]): { cambios: Cambios; errores: ErroresAdmin } {
	const { cambios, errores } = validarCambios(cuerpo, NUEVO, categorias);
	if (errores.cuerpo) return { cambios, errores };
	const c = cuerpo as Record<string, unknown>;
	const faltan: [string, string][] = [
		["nombre", "Escribe el nombre."],
		["categoria", "Elige una categoría."],
		["precio", "Escribe el precio."],
		["descripcion", "Escribe una descripción."],
	];
	for (const [campo, mensaje] of faltan) if (!(campo in c)) errores[campo] = mensaje;
	if (!("slug" in c) && cambios.name) {
		const s = slugDesde(cambios.name);
		if (s.length < 3) errores.slug = "No se pudo formar la dirección desde el nombre: escríbela.";
		else cambios.slug = s;
	}
	return { cambios, errores };
}

async function leerJson(request: Request): Promise<unknown> {
	const declarado = request.headers.get("Content-Length");
	if (declarado !== null && Number(declarado) > TAMANO_MAXIMO) throw new RangeError("tamano");
	const texto = await request.text();
	if (texto.length > TAMANO_MAXIMO) throw new RangeError("tamano");
	return JSON.parse(texto);
}

class SlugOcupado extends Error {}

async function slugLibre(env: Entorno, slug: string, idPropio: number): Promise<void> {
	const otro = await env.DB.prepare("SELECT id FROM products WHERE slug = ? AND id <> ?").bind(slug, idPropio).first();
	if (otro) throw new SlugOcupado();
}

const ruta = (slug: string) => `/producto/${slug}/`;

function auditor(env: Entorno, admin: Admin, ahora: string, sentencias: D1PreparedStatement[], slug: string) {
	return (campo: string, antes: unknown, despues: unknown) =>
		sentencias.push(
			env.DB.prepare(
				"INSERT INTO audit_log (at, actor, entity, entity_id, field, old_value, new_value) VALUES (?, ?, 'product', ?, ?, ?, ?)",
			).bind(ahora, admin.email, slug, campo, antes == null ? null : String(antes), despues == null ? null : String(despues)),
		);
}

const serial = (l: { k: string; v: string }[]) => l.map((s) => `${s.k}: ${s.v}`).join("\n");

async function guardar(env: Entorno, admin: Admin, actual: Producto, cambios: Cambios, categorias: Categoria[]): Promise<number> {
	const ahora = new Date().toISOString();
	const sentencias: D1PreparedStatement[] = [];
	const auditar = auditor(env, admin, ahora, sentencias, actual.slug);

	const columnas = [
		"name",
		"slug",
		"category_id",
		"kind",
		"capacity_l",
		"motor",
		"sku",
		"featured",
		"price_clp",
		"sale_price_clp",
		"sale_from",
		"sale_to",
		"visible",
		"sold_out",
		"short_desc",
	] as const;
	const sets: string[] = [];
	const valores: unknown[] = [];
	for (const col of columnas) {
		const nuevo = cambios[col];
		if (nuevo === undefined || nuevo === actual[col]) continue;
		sets.push(`${col} = ?`);
		valores.push(nuevo);
		if (col === "category_id") {
			auditar("categoria", actual.category_slug, categorias.find((x) => x.id === nuevo)?.slug ?? nuevo);
		} else {
			auditar(col, actual[col], nuevo);
		}
	}

	// Nueva dirección: la antigua (y las que ya apuntaban a ella) redirigen con 301 a la nueva (SSD §8, RM).
	if (cambios.slug !== undefined && cambios.slug !== actual.slug) {
		await slugLibre(env, cambios.slug, actual.id);
		const antes = ruta(actual.slug);
		const despues = ruta(cambios.slug);
		sentencias.push(
			env.DB.prepare("UPDATE redirects SET to_path = ? WHERE to_path = ?").bind(despues, antes),
			env.DB.prepare("DELETE FROM redirects WHERE from_path = ?").bind(despues),
			env.DB.prepare("INSERT OR REPLACE INTO redirects (from_path, to_path, created_at) VALUES (?, ?, ?)").bind(antes, despues, ahora),
		);
	}

	if (cambios.specs) {
		const antes = await especificaciones(env.DB, actual.id);
		if (serial(antes) !== serial(cambios.specs)) {
			sentencias.push(env.DB.prepare("DELETE FROM product_specs WHERE product_id = ?").bind(actual.id));
			cambios.specs.forEach((s, i) =>
				sentencias.push(
					env.DB.prepare("INSERT INTO product_specs (product_id, k, v, sort) VALUES (?, ?, ?, ?)").bind(actual.id, s.k, s.v, i),
				),
			);
			auditar("specs", serial(antes) || null, serial(cambios.specs) || null);
		}
	}
	if (!sentencias.length) return 0;
	sentencias.unshift(
		env.DB.prepare(`UPDATE products SET ${[...sets, "updated_at = ?", "updated_by = ?"].join(", ")} WHERE id = ?`).bind(
			...valores,
			ahora,
			admin.email,
			actual.id,
		),
	);
	await env.DB.batch(sentencias);
	return sentencias.length - 1;
}

/** Crea el producto oculto (visible = 0 salvo que se pida otra cosa) para completar fotos y ficha antes de publicarlo. */
async function crear(env: Entorno, admin: Admin, cambios: Cambios): Promise<void> {
	const slug = cambios.slug as string;
	await slugLibre(env, slug, 0);
	const ahora = new Date().toISOString();
	const sentencias: D1PreparedStatement[] = [
		env.DB.prepare(
			`INSERT INTO products (slug, name, category_id, kind, capacity_l, motor, sku, short_desc, price_clp, sale_price_clp,
        sale_from, sale_to, visible, sold_out, featured, sort, updated_at, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM products), ?, ?)`,
		).bind(
			slug,
			cambios.name,
			cambios.category_id,
			cambios.kind ?? null,
			cambios.capacity_l ?? null,
			cambios.motor ?? null,
			cambios.sku ?? null,
			cambios.short_desc,
			cambios.price_clp,
			cambios.sale_price_clp ?? null,
			cambios.sale_from ?? null,
			cambios.sale_to ?? null,
			cambios.visible ?? 0,
			cambios.sold_out ?? 0,
			cambios.featured ?? 0,
			ahora,
			admin.email,
		),
		// Si la dirección era antes de otro producto, ahora es de este: se quita su redirección.
		env.DB.prepare("DELETE FROM redirects WHERE from_path = ?").bind(ruta(slug)),
	];
	(cambios.specs ?? []).forEach((s, i) =>
		sentencias.push(
			env.DB.prepare("INSERT INTO product_specs (product_id, k, v, sort) VALUES ((SELECT id FROM products WHERE slug = ?), ?, ?, ?)").bind(
				slug,
				s.k,
				s.v,
				i,
			),
		),
	);
	auditor(env, admin, ahora, sentencias, slug)("creado", null, cambios.name);
	await env.DB.batch(sentencias);
}

const OCUPADO = { ok: false, error: "datos", campos: { slug: "Ya hay otro producto con esa dirección." } };

function esUnico(e: unknown): boolean {
	return e instanceof SlugOcupado || (e instanceof Error && /UNIQUE/i.test(e.message));
}

async function detalle(env: Entorno, p: Producto) {
	return {
		...vista(p),
		especificaciones: await especificaciones(env.DB, p.id),
		fotos: (await fotosDe(env.DB, p.id)).map(vistaFoto),
	};
}

export async function manejarAdmin(request: Request, env: Entorno): Promise<Response> {
	const admin = await validarAccess(request, env);
	if (!admin) return json({ ok: false, error: "acceso" }, 403);

	const url = new URL(request.url);
	const escritura = request.method !== "GET" && request.method !== "HEAD";
	if (escritura) {
		const origen = request.headers.get("Origin");
		if (!origen || origen !== url.origin) return json({ ok: false, error: "origen" }, 403);
		const tipo = (request.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
		const subida = request.method === "POST" && RUTA_FOTOS.test(url.pathname);
		const esperado = subida ? "multipart/form-data" : "application/json";
		if (request.method !== "DELETE" && tipo !== esperado) return json({ ok: false, error: "tipo" }, 415);
	}

	const leer = async (): Promise<unknown | Response> => {
		try {
			return await leerJson(request);
		} catch (e) {
			return json({ ok: false, error: e instanceof RangeError ? "tamano" : "datos" }, e instanceof RangeError ? 413 : 400);
		}
	};

	if (url.pathname === "/api/admin/yo" && request.method === "GET") {
		return json({ ok: true, email: admin.email });
	}

	if (url.pathname === "/api/admin/productos") {
		if (request.method === "GET") {
			const [productos, categorias] = await Promise.all([listarProductos(env.DB), listarCategorias(env.DB)]);
			return json({
				ok: true,
				productos: productos.map(vista),
				categorias: categorias.map((c) => ({ slug: c.slug, nombre: c.name })),
			});
		}
		if (request.method === "POST") {
			const cuerpo = await leer();
			if (cuerpo instanceof Response) return cuerpo;
			const { cambios, errores } = validarNuevo(cuerpo, await listarCategorias(env.DB));
			if (Object.keys(errores).length) return json({ ok: false, error: "datos", campos: errores }, 400);
			try {
				await crear(env, admin, cambios);
			} catch (e) {
				if (esUnico(e)) return json(OCUPADO, 409);
				throw e;
			}
			console.log(JSON.stringify({ evento: "producto_creado", slug: cambios.slug }));
			const nuevo = (await obtenerProducto(env.DB, cambios.slug as string)) as Producto;
			return json({ ok: true, producto: await detalle(env, nuevo) }, 201);
		}
		return json({ ok: false, error: "metodo" }, 405, { Allow: "GET, POST" });
	}

	const m = RUTA_PRODUCTO.exec(url.pathname);
	if (m) {
		const actual = await obtenerProducto(env.DB, m[1]);
		if (!actual) return json({ ok: false, error: "no_encontrado" }, 404);
		if (request.method === "GET") {
			return json({ ok: true, producto: await detalle(env, actual) });
		}
		if (request.method === "PATCH") {
			const cuerpo = await leer();
			if (cuerpo instanceof Response) return cuerpo;
			const categorias = await listarCategorias(env.DB);
			const { cambios, errores } = validarCambios(cuerpo, actual, categorias);
			if (Object.keys(errores).length) return json({ ok: false, error: "datos", campos: errores }, 400);
			let n: number;
			try {
				n = await guardar(env, admin, actual, cambios, categorias);
			} catch (e) {
				if (esUnico(e)) return json(OCUPADO, 409);
				throw e;
			}
			console.log(JSON.stringify({ evento: "producto_editado", slug: actual.slug, cambios: n }));
			const nuevo = (await obtenerProducto(env.DB, cambios.slug ?? actual.slug)) as Producto;
			return json({ ok: true, cambios: n, producto: await detalle(env, nuevo) });
		}
		return json({ ok: false, error: "metodo" }, 405, { Allow: "GET, PATCH" });
	}

	const f = RUTA_FOTOS.exec(url.pathname);
	if (f) {
		const producto = await obtenerProducto(env.DB, f[1]);
		if (!producto) return json({ ok: false, error: "no_encontrado" }, 404);
		const id = f[2] ? Number(f[2]) : null;
		if (id === null && request.method === "GET") {
			return json({ ok: true, fotos: (await fotosDe(env.DB, producto.id)).map(vistaFoto) });
		}
		if (id === null && request.method === "POST") return subirFoto(request, env, admin, producto);
		if (id !== null && request.method === "PATCH") {
			const cuerpo = await leer();
			if (cuerpo instanceof Response) return cuerpo;
			return editarFoto(cuerpo, env, admin, producto, id);
		}
		if (id !== null && request.method === "DELETE") return borrarFoto(env, admin, producto, id);
		return json({ ok: false, error: "metodo" }, 405, { Allow: id === null ? "GET, POST" : "PATCH, DELETE" });
	}

	if (url.pathname === "/api/admin/pedidos" && request.method === "GET") {
		const estado = url.searchParams.get("estado");
		if (estado && !ESTADOS.includes(estado as EstadoPedido)) return json({ ok: false, error: "datos" }, 400);
		return json({ ok: true, pedidos: (await listarPedidos(env.DB, estado as EstadoPedido | null)).map(vistaPedido) });
	}

	const o = RUTA_PEDIDO.exec(url.pathname);
	if (o) {
		let p = await pedidoPorNumero(env.DB, o[1]);
		if (!p) return json({ ok: false, error: "no_encontrado" }, 404);
		let flow: number | "revision" | undefined;
		if (o[2]) {
			// Recupera un pago cuyo aviso se perdió: el resultado lo da Flow, no el administrador.
			if (request.method !== "POST") return json({ ok: false, error: "metodo" }, 405, { Allow: "POST" });
			if (!esConsultable(p)) return json({ ok: false, error: "cambio" }, 409);
			try {
				flow = await sincronizarPago(env, p, `flow (consulta de ${admin.email})`);
			} catch (e) {
				if (e instanceof ErrorFlow) return json({ ok: false, error: "flow" }, 502);
				throw e;
			}
			p = (await pedidoPorNumero(env.DB, o[1])) ?? p;
		} else if (request.method === "PATCH") {
			const cuerpo = await leer();
			if (cuerpo instanceof Response) return cuerpo;
			const hacia = (cuerpo as { estado?: unknown } | null)?.estado as EstadoPedido;
			if (!TRANSICIONES[p.status].includes(hacia)) {
				return json({ ok: false, error: "datos", campos: { estado: "Ese cambio de estado no está permitido." } }, 400);
			}
			// Si Flow u otra persona cambió el pedido entre medio, no se pisa: se pide recargar.
			if (!(await cambiarEstado(env.DB, p.commerce_order, [p.status], hacia, admin.email))) {
				return json({ ok: false, error: "cambio" }, 409);
			}
			console.log(JSON.stringify({ evento: "pedido_editado", pedido: p.commerce_order, estado: hacia }));
			p = (await pedidoPorNumero(env.DB, o[1])) ?? p;
		} else if (request.method !== "GET") {
			return json({ ok: false, error: "metodo" }, 405, { Allow: "GET, PATCH" });
		}
		const items = (await itemsDe(env.DB, p.id)).map((i) => ({ slug: i.slug, nombre: i.name, precio: i.unit_price_clp, cantidad: i.qty }));
		return json({ ok: true, pedido: { ...vistaPedido(p), items }, flow });
	}

	if (url.pathname === "/api/admin/historial" && request.method === "GET") {
		const limite = Math.min(Math.max(Number(url.searchParams.get("limite")) || 100, 1), 500);
		const { results } = await env.DB.prepare(
			"SELECT at, actor, entity, entity_id, field, old_value, new_value FROM audit_log ORDER BY id DESC LIMIT ?",
		)
			.bind(limite)
			.all();
		return json({ ok: true, historial: results });
	}

	return json({ ok: false, error: "no_encontrado" }, 404);
}
