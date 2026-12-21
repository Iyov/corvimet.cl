// Fotos de producto en R2 (RA-08, SSD §10.3). El navegador del administrador redimensiona y convierte la foto
// (WebP, o JPEG si el navegador no codifica WebP) y sube cada ancho; el servidor valida los bytes reales
// (no confía en el Content-Type), guarda en R2 y registra en D1 con auditoría. /media/* las sirve públicas.

import type { Admin } from "./access";
import { json } from "./cabeceras";
import type { Entorno } from "./entorno";

export const ANCHOS = [480, 768, 1200, 1600] as const;
const MAXIMO_ARCHIVO = 2 * 1024 * 1024;
const MAXIMO_SUBIDA = 8 * 1024 * 1024;
const MAXIMO_FOTOS = 12;
const CLAVE = /^productos\/[a-z0-9-]{1,80}\/[0-9a-f]{16}-(480|768|1200|1600)\.(webp|jpg)$/;

export interface Foto {
	id: number;
	r2_key: string;
	ext: "webp" | "jpg";
	widths: string;
	width: number;
	height: number;
	alt: string | null;
	sort: number;
	is_main: number;
}

export interface FotoPrincipal extends Foto {
	slug: string;
}

/** Variantes publicadas de una foto: [(url, ancho, alto)] de menor a mayor. */
export function variantes(f: Foto): { url: string; ancho: number; alto: number }[] {
	return f.widths
		.split(",")
		.filter(Boolean)
		.map(Number)
		.sort((a, b) => a - b)
		.map((w) => ({ url: `/media/${f.r2_key}-${w}.${f.ext}`, ancho: w, alto: Math.round((w * f.height) / f.width) }));
}

export function vistaFoto(f: Foto) {
	const v = variantes(f);
	return {
		id: f.id,
		alt: f.alt ?? "",
		principal: f.is_main === 1,
		orden: f.sort,
		ancho: f.width,
		alto: f.height,
		miniatura: v[0]?.url,
		grande: v[v.length - 1]?.url,
	};
}

export async function fotosDe(db: D1Database, productoId: number): Promise<Foto[]> {
	const { results } = await db
		.prepare(
			"SELECT id, r2_key, ext, widths, width, height, alt, sort, is_main FROM product_images WHERE product_id = ? ORDER BY is_main DESC, sort, id",
		)
		.bind(productoId)
		.all<Foto>();
	return results;
}

export async function fotosPrincipales(db: D1Database): Promise<Map<string, FotoPrincipal>> {
	const { results } = await db
		.prepare(
			`SELECT p.slug, i.id, i.r2_key, i.ext, i.widths, i.width, i.height, i.alt, i.sort, i.is_main
       FROM product_images i JOIN products p ON p.id = i.product_id WHERE i.is_main = 1`,
		)
		.all<FotoPrincipal>();
	return new Map(results.map((f) => [f.slug, f]));
}

/** Tipo real por los primeros bytes. */
export function tipoReal(b: Uint8Array): "webp" | "jpg" | null {
	if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
		b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
	if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
	return null;
}

async function huella(datos: Uint8Array): Promise<string> {
	const h = new Uint8Array(await crypto.subtle.digest("SHA-256", datos));
	return [...h.slice(0, 8)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const CONTROL = /[\u0000-\u001f\u007f]/;

function altValido(v: unknown): string | null {
	if (v === null || v === undefined || v === "") return "";
	if (typeof v !== "string") return null;
	const t = v.trim();
	return t.length <= 160 && !CONTROL.test(t) ? t : null;
}

function auditar(env: Entorno, admin: Admin, slug: string, campo: string, antes: string | null, despues: string | null) {
	return env.DB.prepare(
		"INSERT INTO audit_log (at, actor, entity, entity_id, field, old_value, new_value) VALUES (?, ?, 'product', ?, ?, ?, ?)",
	).bind(new Date().toISOString(), admin.email, slug, campo, antes, despues);
}

/** POST /api/admin/productos/:slug/fotos (multipart: alt, ancho, alto y un archivo por ancho, "w480"…"w1600"). */
export async function subirFoto(request: Request, env: Entorno, admin: Admin, producto: { id: number; slug: string }) {
	const declarado = Number(request.headers.get("Content-Length") ?? "0");
	if (declarado > MAXIMO_SUBIDA) return json({ ok: false, error: "tamano" }, 413);
	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return json({ ok: false, error: "datos" }, 400);
	}
	const errores: Record<string, string> = {};
	const alt = altValido(form.get("alt"));
	if (alt === null) errores.alt = "El texto alternativo debe tener hasta 160 caracteres, en una línea.";
	const ancho = Number(form.get("ancho"));
	const alto = Number(form.get("alto"));
	if (!Number.isInteger(ancho) || !Number.isInteger(alto) || ancho < 200 || alto < 100 || ancho > 1600 || alto > 4000) {
		errores.tamano = "La foto debe medir al menos 200 × 100 px.";
	}

	const archivos: { w: number; datos: Uint8Array }[] = [];
	let total = 0;
	let ext: "webp" | "jpg" | null = null;
	for (const w of ANCHOS) {
		const f = form.get(`w${w}`);
		if (f === null) continue;
		if (typeof f === "string") {
			errores[`w${w}`] = "Se esperaba un archivo.";
			continue;
		}
		const datos = new Uint8Array(await f.arrayBuffer());
		total += datos.byteLength;
		const tipo = tipoReal(datos);
		if (datos.byteLength > MAXIMO_ARCHIVO) errores[`w${w}`] = "Cada tamaño debe pesar menos de 2 MB.";
		else if (!tipo) errores[`w${w}`] = "Solo se aceptan fotos WebP o JPEG.";
		else if (ext && tipo !== ext) errores[`w${w}`] = "Todos los tamaños deben tener el mismo formato.";
		else if (w > ancho) errores[`w${w}`] = "Un tamaño no puede ser mayor que la foto.";
		else {
			ext = tipo;
			archivos.push({ w, datos });
		}
	}
	if (!archivos.length && !Object.keys(errores).length) errores.archivo = "Falta la foto.";
	if (total > MAXIMO_SUBIDA) return json({ ok: false, error: "tamano" }, 413);
	if (Object.keys(errores).length) return json({ ok: false, error: "datos", campos: errores }, 400);

	const cuantas = await env.DB.prepare("SELECT COUNT(*) AS n FROM product_images WHERE product_id = ?")
		.bind(producto.id)
		.first<number>("n");
	if ((cuantas ?? 0) >= MAXIMO_FOTOS) {
		return json({ ok: false, error: "datos", campos: { archivo: `Máximo ${MAXIMO_FOTOS} fotos por producto.` } }, 400);
	}

	const mayor = archivos[archivos.length - 1];
	const base = `productos/${producto.slug}/${await huella(mayor.datos)}`;
	const tipo = ext === "webp" ? "image/webp" : "image/jpeg";
	for (const a of archivos) {
		await env.MEDIA.put(`${base}-${a.w}.${ext}`, a.datos, {
			httpMetadata: { contentType: tipo, cacheControl: "public, max-age=31536000, immutable" },
		});
	}
	const principal = (cuantas ?? 0) === 0 ? 1 : 0;
	const anchoMayor = mayor.w;
	const altoMayor = Math.round((anchoMayor * alto) / ancho);
	const ahora = new Date().toISOString();
	try {
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO product_images (product_id, r2_key, alt, sort, is_main, ext, widths, width, height, created_at, created_by)
         VALUES (?, ?, ?, (SELECT COALESCE(MAX(sort), -1) + 1 FROM product_images WHERE product_id = ?), ?, ?, ?, ?, ?, ?, ?)`,
			).bind(producto.id, base, alt || null, producto.id, principal, ext, archivos.map((a) => a.w).join(","), anchoMayor, altoMayor, ahora, admin.email),
			auditar(env, admin, producto.slug, "foto_subida", null, base),
		]);
	} catch (e) {
		// La misma foto ya estaba (r2_key único): los archivos de R2 son idénticos, no hay nada que limpiar.
		if (e instanceof Error && /UNIQUE/.test(e.message)) {
			return json({ ok: false, error: "datos", campos: { archivo: "Esa foto ya está subida." } }, 409);
		}
		throw e;
	}
	console.log(JSON.stringify({ evento: "foto_subida", slug: producto.slug, tamanos: archivos.length }));
	return json({ ok: true, fotos: (await fotosDe(env.DB, producto.id)).map(vistaFoto) }, 201);
}

/** PATCH /api/admin/productos/:slug/fotos/:id  { alt?, principal?: true, orden?: "arriba" | "abajo" } */
export async function editarFoto(
	cuerpo: unknown,
	env: Entorno,
	admin: Admin,
	producto: { id: number; slug: string },
	id: number,
): Promise<Response> {
	const fotos = await fotosDe(env.DB, producto.id);
	const foto = fotos.find((f) => f.id === id);
	if (!foto) return json({ ok: false, error: "no_encontrado" }, 404);
	if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) {
		return json({ ok: false, error: "datos", campos: { cuerpo: "Se esperaba un objeto JSON." } }, 400);
	}
	const c = cuerpo as Record<string, unknown>;
	const errores: Record<string, string> = {};
	for (const k of Object.keys(c)) if (!["alt", "principal", "orden"].includes(k)) errores[k] = "Campo desconocido.";
	const sentencias: D1PreparedStatement[] = [];

	if ("alt" in c) {
		const alt = altValido(c.alt);
		if (alt === null) errores.alt = "El texto alternativo debe tener hasta 160 caracteres, en una línea.";
		else if (alt !== (foto.alt ?? "")) {
			sentencias.push(env.DB.prepare("UPDATE product_images SET alt = ? WHERE id = ?").bind(alt || null, id));
			sentencias.push(auditar(env, admin, producto.slug, "foto_alt", foto.alt, alt || null));
		}
	}
	if ("principal" in c) {
		if (c.principal !== true) errores.principal = "Solo se puede marcar como principal (true).";
		else if (!foto.is_main) {
			const anterior = fotos.find((f) => f.is_main);
			sentencias.push(env.DB.prepare("UPDATE product_images SET is_main = 0 WHERE product_id = ?").bind(producto.id));
			sentencias.push(env.DB.prepare("UPDATE product_images SET is_main = 1 WHERE id = ?").bind(id));
			sentencias.push(auditar(env, admin, producto.slug, "foto_principal", anterior?.r2_key ?? null, foto.r2_key));
		}
	}
	if ("orden" in c) {
		if (c.orden !== "arriba" && c.orden !== "abajo") errores.orden = 'El orden debe ser "arriba" o "abajo".';
		else {
			const porOrden = [...fotos].sort((a, b) => a.sort - b.sort || a.id - b.id);
			const i = porOrden.findIndex((f) => f.id === id);
			const j = c.orden === "arriba" ? i - 1 : i + 1;
			if (j >= 0 && j < porOrden.length) {
				[porOrden[i], porOrden[j]] = [porOrden[j], porOrden[i]];
				porOrden.forEach((f, n) =>
					sentencias.push(env.DB.prepare("UPDATE product_images SET sort = ? WHERE id = ?").bind(n, f.id)),
				);
				sentencias.push(auditar(env, admin, producto.slug, "foto_orden", String(i + 1), String(j + 1)));
			}
		}
	}
	if (Object.keys(errores).length) return json({ ok: false, error: "datos", campos: errores }, 400);
	if (sentencias.length) await env.DB.batch(sentencias);
	return json({ ok: true, fotos: (await fotosDe(env.DB, producto.id)).map(vistaFoto) });
}

/** DELETE /api/admin/productos/:slug/fotos/:id. Si era la principal, pasa a serlo la siguiente. */
export async function borrarFoto(env: Entorno, admin: Admin, producto: { id: number; slug: string }, id: number) {
	const fotos = await fotosDe(env.DB, producto.id);
	const foto = fotos.find((f) => f.id === id);
	if (!foto) return json({ ok: false, error: "no_encontrado" }, 404);
	const sentencias = [
		env.DB.prepare("DELETE FROM product_images WHERE id = ?").bind(id),
		auditar(env, admin, producto.slug, "foto_borrada", foto.r2_key, null),
	];
	const siguiente = fotos.find((f) => f.id !== id);
	if (foto.is_main && siguiente) {
		sentencias.push(env.DB.prepare("UPDATE product_images SET is_main = 1 WHERE id = ?").bind(siguiente.id));
	}
	await env.DB.batch(sentencias);
	// Después de quitarla de D1: si R2 fallara, queda un archivo huérfano pero nunca una foto rota en el sitio.
	await env.MEDIA.delete(variantes(foto).map((v) => v.url.slice("/media/".length)));
	return json({ ok: true, fotos: (await fotosDe(env.DB, producto.id)).map(vistaFoto) });
}

/** GET /media/<clave>: fotos públicas desde R2, inmutables (la clave lleva la huella del contenido). */
export async function servirMedia(request: Request, env: Entorno): Promise<Response> {
	const clave = decodeURIComponent(new URL(request.url).pathname.slice("/media/".length));
	if (!CLAVE.test(clave) || (request.method !== "GET" && request.method !== "HEAD")) {
		return new Response("No encontrado", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
	}
	const objeto = await env.MEDIA.get(clave, { onlyIf: request.headers });
	if (!objeto) return new Response("No encontrado", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
	const headers = new Headers();
	objeto.writeHttpMetadata(headers);
	headers.set("Content-Type", clave.endsWith(".webp") ? "image/webp" : "image/jpeg");
	headers.set("Cache-Control", "public, max-age=31536000, immutable");
	headers.set("ETag", objeto.httpEtag);
	headers.set("X-Content-Type-Options", "nosniff");
	headers.set("Cross-Origin-Resource-Policy", "same-origin");
	headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
	const cuerpo = "body" in objeto && request.method === "GET" ? objeto.body : null;
	return new Response(cuerpo, { status: "body" in objeto ? 200 : 304, headers });
}
