// Páginas y tarjetas armadas con las plantillas que genera tools/diseno.py (public/_plantillas/) y los datos
// de D1. Así un producto creado o renombrado desde el mantenedor se ve igual que los demás, sin redesplegar.
// Marcas: {{campo}} se escapa como texto HTML, {{campo_html}} entra tal cual (lo arma este archivo) y
// %7B%7Bcampo%7D%7D (dentro del mensaje de WhatsApp) se codifica como componente de URL.

import type { Especificacion, Producto } from "./catalogo";
import type { Entorno } from "./entorno";
import { type Foto, variantes } from "./fotos";
import { formatoClp, type PrecioVigente, ultimoDiaChile } from "./precio";

/** Dominio final: igual que las URL absolutas del SEO estático (tools/diseno.py). */
export const DOMINIO = "https://corvimet.cl";

export interface CategoriaSitio {
	slug: string;
	nombre: string;
	corto: string;
}

interface Manifiesto {
	categorias: CategoriaSitio[];
	imagenes: Record<string, [string, number, number][]>;
	imagen_defecto: string;
	motores: Record<string, string>;
}

export interface Plantillas {
	ficha: string;
	tarjeta: string;
	manifiesto: Manifiesto;
	/** Cabeceras de _headers (CSP, HSTS…) de la respuesta de la plantilla, para la página armada. */
	cabeceras: Headers;
}

export interface Variante {
	url: string;
	ancho: number;
	alto: number;
}

const SIZES_TARJETA = "(min-width: 1100px) 260px, (min-width: 700px) 30vw, 46vw";
const SIZES_FICHA = "(min-width: 900px) 560px, 100vw";
const SIN_FOTO =
	"data:image/svg+xml," +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="800" height="600" fill="#ecebe6"/><text x="400" y="310" font-family="system-ui,sans-serif" font-size="36" fill="#6b6b63" text-anchor="middle">Foto próximamente</text></svg>',
	);

export function escapar(t: string): string {
	return t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Igual que normalizar() de diseno.py: minúsculas y sin tildes (buscador de la tienda). */
export function normalizar(t: string): string {
	return t.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
}

export function llenar(plantilla: string, valores: Record<string, string>): string {
	// Una sola pasada: lo que se inserta no se vuelve a revisar, así un nombre con "{{…}}" no se expande.
	return plantilla.replace(/\{\{([a-z_]+)\}\}|%7B%7B([a-z_]+)%7D%7D/g, (_m, texto?: string, url?: string) => {
		const campo = (texto ?? url) as string;
		const valor = valores[campo] ?? "";
		if (url) return encodeURIComponent(valor);
		return campo.endsWith("_html") ? valor : escapar(valor);
	});
}

// Las plantillas cambian solo con un despliegue, que crea isolates nuevos: se guardan por isolate.
let cache: Promise<Plantillas> | null = null;

export function cargarPlantillas(env: Entorno, base: string): Promise<Plantillas> {
	cache ??= (async () => {
		const leer = async (archivo: string) => {
			const r = await env.ASSETS.fetch(new Request(new URL(`/_plantillas/${archivo}`, base)));
			if (!r.ok) throw new Error(`plantilla ${archivo}: ${r.status}`);
			return r;
		};
		const [ficha, tarjeta, manifiesto] = await Promise.all([leer("producto.tpl"), leer("tarjeta.tpl"), leer("catalogo.json")]);
		// .tpl no tiene un tipo de texto conocido: se decodifica como UTF-8 a mano.
		const texto = async (r: Response) => new TextDecoder().decode(await r.arrayBuffer());
		return {
			cabeceras: new Headers(ficha.headers),
			ficha: await texto(ficha),
			tarjeta: await texto(tarjeta),
			manifiesto: (await manifiesto.json()) as Manifiesto,
		};
	})();
	cache.catch(() => {
		cache = null;
	});
	return cache;
}

export function htmlPrecio(v: PrecioVigente): string {
	return v.oferta
		? `<del class="precio-antes">${formatoClp(v.normal)}</del> <ins class="precio-oferta">${formatoClp(v.precio)}</ins>`
		: formatoClp(v.precio);
}

export function etiquetas(p: Producto, v: PrecioVigente): string {
	let h = "";
	if (v.oferta) h += `<span class="etiqueta etiqueta-oferta">Oferta${v.hasta ? " hasta el " + ultimoDiaChile(v.hasta).texto : ""}</span>`;
	if (p.sold_out) h += `<span class="etiqueta etiqueta-agotado">Agotado</span>`;
	return h;
}

/** Fotos del producto: la principal subida a R2 o, si no hay, la de WordPress (image_base) publicada. */
export function fotosProducto(p: Producto, principal: Foto | undefined, pl: Plantillas): { vs: Variante[]; alt: string } {
	if (principal) return { vs: variantes(principal), alt: principal.alt || p.name };
	const wp = p.image_base ? pl.manifiesto.imagenes[p.image_base] : undefined;
	return { vs: (wp ?? []).map(([url, ancho, alto]) => ({ url, ancho, alto })), alt: p.name };
}

/** Igual que img() de diseno.py. */
export function htmlImg(vs: Variante[], alt: string, sizes: string, maxAncho: number, prioridad: boolean): string {
	const carga = prioridad ? 'fetchpriority="high"' : 'loading="lazy"';
	if (!vs.length) return `<img src="${SIN_FOTO}" width="800" height="600" alt="${escapar(alt)}" ${carga} decoding="async">`;
	const usar = vs.filter((v) => v.ancho <= maxAncho);
	const lista = usar.length ? usar : vs.slice(0, 1);
	const src = lista.find((v) => v.ancho >= 600) ?? lista[lista.length - 1];
	const srcset = lista.map((v) => `${v.url} ${v.ancho}w`).join(", ");
	return (
		`<img src="${src.url}" srcset="${srcset}" sizes="${sizes}" width="${src.ancho}" height="${src.alto}" ` +
		`alt="${escapar(alt)}" ${carga} decoding="async">`
	);
}

function categoria(p: Producto, pl: Plantillas): CategoriaSitio {
	return (
		pl.manifiesto.categorias.find((c) => c.slug === p.category_slug) ?? {
			slug: p.category_slug,
			nombre: p.category_name,
			corto: p.category_name,
		}
	);
}

function textoBusqueda(p: Producto, cat: CategoriaSitio): string {
	const partes = [p.name, p.kind ?? "", cat.corto];
	if (p.capacity_l) partes.push(`${p.capacity_l}l`, `${p.capacity_l} litros`);
	if (p.motor === "electrico") partes.push("electrico electrica");
	else if (p.motor === "bencinero") partes.push("bencinero bencinera bencina");
	return normalizar(partes.join(" "));
}

export interface DatosProducto {
	p: Producto;
	v: PrecioVigente;
	foto?: Foto;
}

export function tarjetaHtml(d: DatosProducto, pl: Plantillas, prioridad = false): string {
	const { p, v } = d;
	const cat = categoria(p, pl);
	const detalles: string[] = [];
	if (p.capacity_l) detalles.push(`${p.capacity_l} litros`);
	if (p.motor) detalles.push(pl.manifiesto.motores[p.motor] ?? p.motor);
	const { vs, alt } = fotosProducto(p, d.foto, pl);
	return llenar(pl.tarjeta, {
		slug: p.slug,
		cat: p.category_slug,
		motor: p.motor ?? "",
		cap: p.capacity_l ? String(p.capacity_l) : "",
		texto: textoBusqueda(p, cat),
		href: `/producto/${p.slug}/`,
		foto_html: htmlImg(vs, alt, SIZES_TARJETA, 768, prioridad),
		cat_corto: cat.corto,
		nombre: p.name,
		detalle_html: detalles.length ? `<p class="tarjeta-det">${escapar(detalles.join(" · "))}</p>` : "",
		precio_html: htmlPrecio(v),
		etiquetas_html: etiquetas(p, v),
	});
}

/** Productos de la misma categoría, primero los del mismo tipo y de capacidad parecida (como diseno.py). */
export function relacionados(d: DatosProducto, todos: DatosProducto[]): DatosProducto[] {
	const { p } = d;
	return todos
		.filter((x) => x.p.visible && x.p.category_slug === p.category_slug && x.p.id !== p.id)
		.map((x, i) => ({ x, i }))
		.sort(
			(a, b) =>
				Number(a.x.p.kind !== p.kind) - Number(b.x.p.kind !== p.kind) ||
				Math.abs((a.x.p.capacity_l ?? 0) - (p.capacity_l ?? 0)) - Math.abs((b.x.p.capacity_l ?? 0) - (p.capacity_l ?? 0)) ||
				a.i - b.i,
		)
		.slice(0, 4)
		.map(({ x }) => x);
}

export function ldFicha(d: DatosProducto, cat: CategoriaSitio, imagen: string): string {
	const { p, v } = d;
	const ruta = `${DOMINIO}/producto/${p.slug}/`;
	const oferta: Record<string, unknown> = {
		"@type": "Offer",
		url: ruta,
		price: v.precio,
		priceCurrency: "CLP",
		availability: p.sold_out ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
		itemCondition: "https://schema.org/NewCondition",
		seller: { "@type": "Organization", name: "Corvimet", url: `${DOMINIO}/` },
	};
	if (v.oferta && v.hasta) oferta.priceValidUntil = ultimoDiaChile(v.hasta).iso;
	const producto: Record<string, unknown> = {
		"@type": "Product",
		"@id": `${ruta}#producto`,
		name: p.name,
		description: p.short_desc,
		image: [imagen],
		url: ruta,
		...(p.sku ? { sku: p.sku } : {}),
		brand: { "@type": "Brand", name: "Corvimet" },
		category: cat.nombre,
		offers: oferta,
	};
	const migas = {
		"@type": "BreadcrumbList",
		itemListElement: [
			[`${DOMINIO}/`, "Inicio"],
			[`${DOMINIO}/categoria-producto/${cat.slug}/`, cat.corto],
			[ruta, p.name],
		].map(([item, name], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
	};
	// Dentro de <script> no puede aparecer "</script>": se escapa "<".
	return JSON.stringify({ "@context": "https://schema.org", "@graph": [producto, migas] }).replace(/</g, "\\u003c");
}

export function fichaHtml(d: DatosProducto, specs: Especificacion[], todos: DatosProducto[], pl: Plantillas): string {
	const { p, v } = d;
	const cat = categoria(p, pl);
	const { vs, alt } = fotosProducto(p, d.foto, pl);
	const imagen = vs.length ? DOMINIO + vs[vs.length - 1].url : pl.manifiesto.imagen_defecto;
	const filas: [string, string][] = [];
	if (p.kind) filas.push(["Tipo", p.kind]);
	filas.push(["Categoría", cat.nombre]);
	if (p.capacity_l) filas.push(["Capacidad", `${p.capacity_l} litros`]);
	if (p.motor) filas.push(["Motor", pl.manifiesto.motores[p.motor] ?? p.motor]);
	if (p.sku) filas.push(["Código", p.sku]);
	for (const s of specs) filas.push([s.k, s.v]);
	const html = llenar(pl.ficha, {
		slug: p.slug,
		nombre: p.name,
		descripcion: p.short_desc,
		cat_slug: cat.slug,
		cat_corto: cat.corto,
		cat_nombre: cat.nombre,
		precio: formatoClp(v.precio),
		precio_num: String(v.precio),
		precio_html: htmlPrecio(v),
		etiquetas_html: etiquetas(p, v),
		agotado: String(p.sold_out),
		imagen,
		foto_html: htmlImg(vs, alt, SIZES_FICHA, 1600, true),
		tabla_html: filas.map(([k, val]) => `<tr><th scope="row">${escapar(k)}</th><td>${escapar(val)}</td></tr>`).join(""),
		relacionados_html: relacionados(d, todos)
			.map((x) => tarjetaHtml(x, pl))
			.join(""),
	});
	const ld = ldFicha(d, cat, imagen);
	return html.replace(
		/(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/,
		(_m, abre: string, cierra: string) => abre + ld + cierra,
	);
}
