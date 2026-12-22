// Datos vivos sobre el HTML estático (SSD §5.2, D10): el diseño y el SEO siguen siendo archivos de public/
// (tools/diseno.py) y el Worker cambia con HTMLRewriter lo que viene de D1: precio vigente y oferta, agotado,
// visible, descripción, ficha técnica, mensaje de WhatsApp y JSON-LD. Si D1 falla, se sirve la página tal cual.

import { especificaciones, type Especificacion, listarProductos, type Producto } from "./catalogo";
import type { Entorno } from "./entorno";
import { type FotoPrincipal, fotosPrincipales, variantes } from "./fotos";
import { formatoClp, precioVigente, type PrecioVigente, ultimoDiaChile } from "./precio";

const RUTA_PRODUCTO = /^\/producto\/([a-z0-9-]+)\/$/;
/** Dominio final: igual que las URL absolutas del SEO estático (tools/diseno.py). */
const DOMINIO = "https://corvimet.cl";

/** Páginas con precios: portada, tienda, categorías y fichas. */
export function esPaginaConDatos(pathname: string): boolean {
	return (
		pathname === "/" ||
		pathname === "/tienda/" ||
		pathname.startsWith("/categoria-producto/") ||
		RUTA_PRODUCTO.test(pathname)
	);
}

function escapar(t: string): string {
	return t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function htmlPrecio(v: PrecioVigente): string {
	return v.oferta
		? `<del class="precio-antes">${formatoClp(v.normal)}</del> <ins class="precio-oferta">${formatoClp(v.precio)}</ins>`
		: formatoClp(v.precio);
}

function etiquetas(p: Producto, v: PrecioVigente): string {
	let h = "";
	if (v.oferta) h += `<span class="etiqueta etiqueta-oferta">Oferta${v.hasta ? " hasta el " + ultimoDiaChile(v.hasta).texto : ""}</span>`;
	if (p.sold_out) h += `<span class="etiqueta etiqueta-agotado">Agotado</span>`;
	return h;
}

async function noEncontrada(request: Request, env: Entorno): Promise<Response> {
	const r = await env.ASSETS.fetch(new Request(new URL("/404.html", request.url), { headers: request.headers }));
	return new Response(r.body, { status: 404, headers: r.headers });
}

/** Actualiza el JSON-LD Product de la ficha: precio vigente, fin de la oferta y disponibilidad. */
export function ajustarLd(texto: string, p: Producto, v: PrecioVigente, imagen?: string): string {
	const ld = JSON.parse(texto) as Record<string, unknown> | Record<string, unknown>[];
	const nodos = Array.isArray(ld) ? ld : Array.isArray(ld["@graph"]) ? (ld["@graph"] as Record<string, unknown>[]) : [ld];
	for (const n of nodos) {
		if (n["@type"] !== "Product" || typeof n.offers !== "object" || n.offers === null) continue;
		if (imagen) n.image = [imagen];
		const o = n.offers as Record<string, unknown>;
		o.price = v.precio;
		o.availability = p.sold_out ? "https://schema.org/OutOfStock" : "https://schema.org/InStock";
		if (v.oferta && v.hasta) o.priceValidUntil = ultimoDiaChile(v.hasta).iso;
		else delete o.priceValidUntil;
	}
	// Dentro de <script> no puede aparecer "</script>": se escapa "<".
	return JSON.stringify(ld).replace(/</g, "\\u003c");
}

export async function conDatosVivos(request: Request, env: Entorno): Promise<Response> {
	const respuesta = await env.ASSETS.fetch(request);
	const tipo = respuesta.headers.get("Content-Type") ?? "";
	if (respuesta.status !== 200 || !tipo.includes("text/html")) return respuesta;

	let productos: Map<string, Producto>;
	let fotos: Map<string, FotoPrincipal>;
	let specs: Especificacion[] | null = null;
	const slugFicha = RUTA_PRODUCTO.exec(new URL(request.url).pathname)?.[1];
	try {
		const [lista, principales] = await Promise.all([listarProductos(env.DB), fotosPrincipales(env.DB)]);
		productos = new Map(lista.map((p) => [p.slug, p]));
		fotos = principales;
		const ficha = slugFicha ? productos.get(slugFicha) : undefined;
		if (slugFicha && ficha && !ficha.visible) return noEncontrada(request, env);
		if (ficha) specs = await especificaciones(env.DB, ficha.id);
	} catch (e) {
		console.log(JSON.stringify({ evento: "datos_vivos_error", mensaje: e instanceof Error ? e.message : "?" }));
		return respuesta;
	}
	const ahora = new Date();
	const vigente = new Map([...productos].map(([slug, p]) => [slug, precioVigente(p, ahora)]));

	const fotoFicha = slugFicha ? fotos.get(slugFicha) : undefined;
	const grandeFicha = fotoFicha ? DOMINIO + variantes(fotoFicha).at(-1)?.url : undefined;

	let ld = "";
	const reescritor = new HTMLRewriter()
		.on("img[data-foto]", {
			element(el) {
				const f = fotos.get(el.getAttribute("data-foto") ?? "");
				if (!f) return;
				const vs = variantes(f);
				const tope = el.getAttribute("fetchpriority") === "high" ? Infinity : 768; // tarjetas: hasta 768 px
				const usar = vs.filter((x) => x.ancho <= tope);
				const lista = usar.length ? usar : vs.slice(0, 1);
				const src = lista.find((x) => x.ancho >= 600) ?? lista[lista.length - 1];
				el.setAttribute("src", src.url);
				el.setAttribute("srcset", lista.map((x) => `${x.url} ${x.ancho}w`).join(", "));
				el.setAttribute("width", String(src.ancho));
				el.setAttribute("height", String(src.alto));
				if (f.alt) el.setAttribute("alt", f.alt);
			},
		})
		.on("li.tarjeta[data-slug]", {
			element(el) {
				const p = productos.get(el.getAttribute("data-slug") ?? "");
				if (p && !p.visible) el.remove();
			},
		})
		.on("[data-precio]", {
			element(el) {
				const slug = el.getAttribute("data-precio") ?? "";
				const p = productos.get(slug);
				const v = vigente.get(slug);
				if (!p || !v) return;
				el.setInnerContent(htmlPrecio(v), { html: true });
				const e = etiquetas(p, v);
				if (e) el.after(e, { html: true });
			},
		})
		.on("a[data-precio-base]", {
			element(el) {
				const v = slugFicha ? vigente.get(slugFicha) : undefined;
				const base = Number(el.getAttribute("data-precio-base"));
				if (!v || !base || base === v.precio) return;
				const antes = encodeURIComponent(formatoClp(base));
				const despues = encodeURIComponent(formatoClp(v.precio));
				for (const atributo of ["href", "data-mensaje"]) {
					const valor = el.getAttribute(atributo);
					if (valor) el.setAttribute(atributo, valor.split(antes).join(despues));
				}
				el.setAttribute("data-precio-base", String(v.precio));
			},
		})
		.on("[data-descripcion]", {
			element(el) {
				const p = productos.get(el.getAttribute("data-descripcion") ?? "");
				if (p?.short_desc) el.setInnerContent(p.short_desc);
			},
		})
		.on("table[data-specs]", {
			element(el) {
				if (!specs?.length) return;
				el.append(specs.map((s) => `<tr><th scope="row">${escapar(s.k)}</th><td>${escapar(s.v)}</td></tr>`).join(""), {
					html: true,
				});
			},
		});

	if (grandeFicha) {
		reescritor.on('meta[property="og:image"], meta[name="twitter:image"]', {
			element(el) {
				el.setAttribute("content", grandeFicha);
			},
		});
	}

	if (slugFicha && productos.has(slugFicha)) {
		const p = productos.get(slugFicha) as Producto;
		const v = vigente.get(slugFicha) as PrecioVigente;
		reescritor.on('script[type="application/ld+json"]', {
			text(trozo) {
				ld += trozo.text;
				trozo.remove();
				if (trozo.lastInTextNode) {
					let salida = ld;
					try {
						salida = ajustarLd(ld, p, v, grandeFicha);
					} catch {
						/* JSON-LD inesperado: se deja como estaba */
					}
					trozo.after(salida, { html: true });
					ld = "";
				}
			},
		});
	}

	const r = reescritor.transform(respuesta);
	const salida = new Response(r.body, r);
	// El precio cambia sin redesplegar: que el navegador revalide siempre.
	salida.headers.set("Cache-Control", "no-cache");
	salida.headers.delete("ETag");
	return salida;
}
