// API del mantenedor (/api/admin/*, RA-01, RA-02, RA-05; SSD §8 y §10.2).
// Orden: Access (JWT) → Origin y tipo en las escrituras → validación → cambios + auditoría en un solo batch.

import { type Admin, validarAccess } from "./access";
import { json } from "./cabeceras";
import { especificaciones, listarProductos, obtenerProducto, type Producto } from "./catalogo";
import type { Entorno } from "./entorno";
import { borrarFoto, editarFoto, fotosDe, subirFoto, vistaFoto } from "./fotos";
import { chileAUtc, precioVigente, utcAChile } from "./precio";

const TAMANO_MAXIMO = 32 * 1024;
const PRECIO_MAXIMO = 100_000_000;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const RUTA_PRODUCTO = /^\/api\/admin\/productos\/([a-z0-9-]{1,80})$/;
const RUTA_FOTOS = /^\/api\/admin\/productos\/([a-z0-9-]{1,80})\/fotos(?:\/(\d{1,9}))?$/;

function vista(p: Producto) {
	const v = precioVigente(p);
	return {
		slug: p.slug,
		nombre: p.name,
		categoria: p.category_name,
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

function entero(v: unknown): number | null {
	return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= PRECIO_MAXIMO ? v : null;
}

function textoLimpio(v: unknown, min: number, max: number): string | null {
	if (typeof v !== "string") return null;
	const t = v.trim().replace(/\r\n?/g, "\n");
	return t.length >= min && t.length <= max && !CONTROL.test(t) ? t : null;
}

/** Valida el cuerpo del PATCH contra el producto actual. Devuelve los cambios normalizados o los errores. */
export function validarCambios(cuerpo: unknown, actual: Producto): { cambios: Cambios; errores: ErroresAdmin } {
	const errores: ErroresAdmin = {};
	const cambios: Cambios = {};
	if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) {
		return { cambios, errores: { cuerpo: "Se esperaba un objeto JSON." } };
	}
	const c = cuerpo as Record<string, unknown>;
	const conocidos = ["precio", "oferta", "visible", "agotado", "descripcion", "especificaciones"];
	for (const k of Object.keys(c)) if (!conocidos.includes(k)) errores[k] = "Campo desconocido.";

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
			const desde = of.desde == null || of.desde === "" ? null : chileAUtc(String(of.desde));
			const hasta = of.hasta == null || of.hasta === "" ? null : chileAUtc(String(of.hasta));
			if (precio === null || precio === 0) errores["oferta.precio"] = "Escribe el precio de oferta.";
			else if (precio >= precioNormal) errores["oferta.precio"] = "La oferta debe ser menor que el precio normal.";
			if (of.desde != null && of.desde !== "" && desde === null) errores["oferta.desde"] = "Fecha de inicio no válida.";
			if (of.hasta != null && of.hasta !== "" && hasta === null) errores["oferta.hasta"] = "Fecha de término no válida.";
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
				const k = textoLimpio(f.k, 1, 60);
				const v = textoLimpio(f.v, 1, 200);
				if (k === null || v === null || k.includes("\n") || v.includes("\n")) {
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

async function leerJson(request: Request): Promise<unknown> {
	const declarado = request.headers.get("Content-Length");
	if (declarado !== null && Number(declarado) > TAMANO_MAXIMO) throw new RangeError("tamano");
	const texto = await request.text();
	if (texto.length > TAMANO_MAXIMO) throw new RangeError("tamano");
	return JSON.parse(texto);
}

async function guardar(env: Entorno, admin: Admin, actual: Producto, cambios: Cambios): Promise<number> {
	const ahora = new Date().toISOString();
	const sentencias: D1PreparedStatement[] = [];
	const auditar = (campo: string, antes: unknown, despues: unknown) =>
		sentencias.push(
			env.DB.prepare(
				"INSERT INTO audit_log (at, actor, entity, entity_id, field, old_value, new_value) VALUES (?, ?, 'product', ?, ?, ?, ?)",
			).bind(ahora, admin.email, actual.slug, campo, antes === null ? null : String(antes), despues === null ? null : String(despues)),
		);

	const columnas = ["price_clp", "sale_price_clp", "sale_from", "sale_to", "visible", "sold_out", "short_desc"] as const;
	const sets: string[] = [];
	const valores: unknown[] = [];
	for (const col of columnas) {
		const nuevo = cambios[col];
		if (nuevo === undefined || nuevo === actual[col]) continue;
		sets.push(`${col} = ?`);
		valores.push(nuevo);
		auditar(col, actual[col], nuevo);
	}

	if (cambios.specs) {
		const antes = await especificaciones(env.DB, actual.id);
		const serial = (l: { k: string; v: string }[]) => l.map((s) => `${s.k}: ${s.v}`).join("\n");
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
		env.DB.prepare(
			`UPDATE products SET ${[...sets, "updated_at = ?", "updated_by = ?"].join(", ")} WHERE id = ?`,
		).bind(...valores, ahora, admin.email, actual.id),
	);
	await env.DB.batch(sentencias);
	return sentencias.length - 1;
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

	if (url.pathname === "/api/admin/yo" && request.method === "GET") {
		return json({ ok: true, email: admin.email });
	}

	if (url.pathname === "/api/admin/productos" && request.method === "GET") {
		const productos = await listarProductos(env.DB);
		return json({ ok: true, productos: productos.map(vista) });
	}

	const m = RUTA_PRODUCTO.exec(url.pathname);
	if (m) {
		const actual = await obtenerProducto(env.DB, m[1]);
		if (!actual) return json({ ok: false, error: "no_encontrado" }, 404);
		if (request.method === "GET") {
			return json({
				ok: true,
				producto: {
					...vista(actual),
					especificaciones: await especificaciones(env.DB, actual.id),
					fotos: (await fotosDe(env.DB, actual.id)).map(vistaFoto),
				},
			});
		}
		if (request.method === "PATCH") {
			let cuerpo: unknown;
			try {
				cuerpo = await leerJson(request);
			} catch (e) {
				return json({ ok: false, error: e instanceof RangeError ? "tamano" : "datos" }, e instanceof RangeError ? 413 : 400);
			}
			const { cambios, errores } = validarCambios(cuerpo, actual);
			if (Object.keys(errores).length) return json({ ok: false, error: "datos", campos: errores }, 400);
			const n = await guardar(env, admin, actual, cambios);
			console.log(JSON.stringify({ evento: "producto_editado", slug: actual.slug, cambios: n }));
			const nuevo = (await obtenerProducto(env.DB, actual.slug)) as Producto;
			return json({
				ok: true,
				cambios: n,
				producto: { ...vista(nuevo), especificaciones: await especificaciones(env.DB, nuevo.id) },
			});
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
			let cuerpo: unknown;
			try {
				cuerpo = await leerJson(request);
			} catch (e) {
				return json({ ok: false, error: e instanceof RangeError ? "tamano" : "datos" }, e instanceof RangeError ? 413 : 400);
			}
			return editarFoto(cuerpo, env, admin, producto, id);
		}
		if (id !== null && request.method === "DELETE") return borrarFoto(env, admin, producto, id);
		return json({ ok: false, error: "metodo" }, 405, { Allow: id === null ? "GET, POST" : "PATCH, DELETE" });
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
