// Datos vivos (SSD §5.2, D10). Con D1 disponible, todo lo que depende del catálogo sale de D1:
// - fichas (/producto/<slug>/): se arman con la plantilla de tools/diseno.py (src/plantillas.ts), así existen
//   también los productos creados o renombrados desde el mantenedor; un slug antiguo redirige con 301;
// - portada, tienda y categorías: el HTML estático con las tarjetas rearmadas (HTMLRewriter en ul[data-lista])
//   y los conteos por categoría;
// - sitemap.xml: las páginas estáticas más los productos visibles.
// Si D1 o las plantillas fallan, se sirve el HTML estático tal cual (generado desde config/catalogo.json).

import { conCabeceras } from "./cabeceras";
import { especificaciones, listarProductos, redireccion } from "./catalogo";
import type { Entorno } from "./entorno";
import { fotosPrincipales } from "./fotos";
import { cargarPlantillas, DOMINIO, type DatosProducto, fichaHtml, type Plantillas, tarjetaHtml } from "./plantillas";
import { precioVigente } from "./precio";

const RUTA_PRODUCTO = /^\/producto\/([a-z0-9-]{1,80})\/$/;
const PRODUCTO_SIN_BARRA = /^\/producto\/([a-z0-9-]{1,80})$/;

/** Rutas que atiende este módulo: portada, tienda, categorías, fichas, sitemap y las plantillas (privadas). */
export function esPaginaConDatos(pathname: string): boolean {
	return (
		pathname === "/" ||
		pathname === "/tienda/" ||
		pathname === "/sitemap.xml" ||
		pathname.startsWith("/categoria-producto/") ||
		pathname.startsWith("/producto/") ||
		pathname.startsWith("/_plantillas/")
	);
}

function registrarError(e: unknown) {
	console.log(JSON.stringify({ evento: "datos_vivos_error", mensaje: e instanceof Error ? e.message : "?" }));
}

async function noEncontrada(request: Request, env: Entorno): Promise<Response> {
	const r = await env.ASSETS.fetch(new Request(new URL("/404.html", request.url), { headers: request.headers }));
	return new Response(r.body, { status: 404, headers: r.headers });
}

function sinCache(r: Response): Response {
	const salida = new Response(r.body, r);
	// El catálogo cambia sin redesplegar: que el navegador revalide siempre.
	salida.headers.set("Cache-Control", "no-cache");
	salida.headers.delete("ETag");
	return salida;
}

async function catalogo(env: Entorno): Promise<DatosProducto[]> {
	const [lista, fotos] = await Promise.all([listarProductos(env.DB), fotosPrincipales(env.DB)]);
	const ahora = new Date();
	return lista.map((p) => ({ p, v: precioVigente(p, ahora), foto: fotos.get(p.slug) }));
}

async function ficha(request: Request, env: Entorno, slug: string): Promise<Response> {
	let todos: DatosProducto[];
	let pl: Plantillas;
	try {
		[todos, pl] = await Promise.all([catalogo(env), cargarPlantillas(env, request.url)]);
	} catch (e) {
		registrarError(e);
		return env.ASSETS.fetch(request);
	}
	const d = todos.find((x) => x.p.slug === slug);
	if (!d) {
		const destino = await redireccion(env.DB, `/producto/${slug}/`).catch(() => null);
		if (destino) return conCabeceras(new Response(null, { status: 301, headers: { Location: destino } }));
		return noEncontrada(request, env);
	}
	if (!d.p.visible) return noEncontrada(request, env);
	const html = fichaHtml(d, await especificaciones(env.DB, d.p.id), todos, pl);
	const cabeceras = new Headers(pl.cabeceras);
	cabeceras.set("Content-Type", "text/html; charset=utf-8");
	cabeceras.delete("Content-Length");
	return sinCache(new Response(request.method === "HEAD" ? null : html, { status: 200, headers: cabeceras }));
}

async function listados(request: Request, env: Entorno): Promise<Response> {
	const respuesta = await env.ASSETS.fetch(request);
	const tipo = respuesta.headers.get("Content-Type") ?? "";
	if (respuesta.status !== 200 || !tipo.includes("text/html")) return respuesta;
	let visibles: DatosProducto[];
	let pl: Plantillas;
	try {
		const [todos, plantillas] = await Promise.all([catalogo(env), cargarPlantillas(env, request.url)]);
		visibles = todos.filter((x) => x.p.visible);
		pl = plantillas;
	} catch (e) {
		registrarError(e);
		return respuesta;
	}
	const r = new HTMLRewriter()
		.on("ul[data-lista]", {
			element(el) {
				const lista = el.getAttribute("data-lista") ?? "";
				const elegidos =
					lista === "todos"
						? visibles
						: lista === "destacados"
							? visibles.filter((x) => x.p.featured)
							: visibles.filter((x) => x.p.category_slug === lista);
				// En la tienda y las categorías, las 2 primeras fotos cargan con prioridad (como diseno.py).
				const prioridad = lista !== "destacados";
				el.setInnerContent(elegidos.map((x, i) => tarjetaHtml(x, pl, prioridad && i < 2)).join(""), { html: true });
			},
		})
		.on("[data-cuantos]", {
			element(el) {
				const cat = el.getAttribute("data-cuantos");
				const n = visibles.filter((x) => x.p.category_slug === cat).length;
				el.setInnerContent(n === 1 ? "1 producto" : `${n} productos`);
			},
		})
		.transform(respuesta);
	return sinCache(r);
}

async function sitemap(request: Request, env: Entorno): Promise<Response> {
	const respuesta = await env.ASSETS.fetch(request);
	if (respuesta.status !== 200) return respuesta;
	const texto = await respuesta.text();
	let productos: string;
	try {
		const { results } = await env.DB.prepare("SELECT slug FROM products WHERE visible = 1 ORDER BY sort, id").all<{
			slug: string;
		}>();
		productos = results.map((r) => `  <url><loc>${DOMINIO}/producto/${r.slug}/</loc></url>\n`).join("");
	} catch (e) {
		registrarError(e);
		return new Response(texto, respuesta);
	}
	const sinProductos = texto.replace(/ {2}<url><loc>[^<]*\/producto\/[^<]*<\/loc><\/url>\n/g, "");
	const salida = sinProductos.replace("</urlset>", () => productos + "</urlset>");
	const r = new Response(salida, respuesta);
	r.headers.delete("Content-Length");
	return sinCache(r);
}

export async function conDatosVivos(request: Request, env: Entorno): Promise<Response> {
	const { pathname } = new URL(request.url);
	// Las plantillas son internas: solo el Worker las lee (env.ASSETS no pasa por aquí).
	if (pathname.startsWith("/_plantillas/")) return noEncontrada(request, env);
	if (pathname === "/sitemap.xml") return sitemap(request, env);
	const sinBarra = PRODUCTO_SIN_BARRA.exec(pathname);
	if (sinBarra) return conCabeceras(new Response(null, { status: 301, headers: { Location: `/producto/${sinBarra[1]}/` } }));
	const m = RUTA_PRODUCTO.exec(pathname);
	if (m) return ficha(request, env, m[1]);
	if (pathname.startsWith("/producto/")) return env.ASSETS.fetch(request);
	return listados(request, env);
}
