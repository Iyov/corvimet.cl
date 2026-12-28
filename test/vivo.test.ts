import { env, SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entorno } from "../src/entorno";
import { ldFicha } from "../src/plantillas";
import { conDatosVivos } from "../src/vivo";

const BASE = "https://prueba.corvimet.workers.dev";
const pagina = async (ruta: string) => {
	const r = await SELF.fetch(BASE + ruta);
	return { r, html: await r.text() };
};
const sql = (q: string, ...v: unknown[]) => env.DB.prepare(q).bind(...v).run();

beforeEach(() => {
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("datos vivos en las páginas", () => {
	it("la ficha muestra el precio de D1, también en WhatsApp y en el JSON-LD", async () => {
		await sql("UPDATE products SET price_clp = 600000 WHERE slug = 'betonera-130l-electrica'");
		const { r, html } = await pagina("/producto/betonera-130l-electrica/");
		expect(r.status).toBe(200);
		expect(html).toContain('data-precio="betonera-130l-electrica">$600.000</span>');
		expect(html).toContain("Precio%3A%20%24600.000");
		expect(html).not.toContain("Precio%3A%20%24595.000");
		expect(html).toContain('"price":600000');
		expect(r.headers.get("Cache-Control")).toBe("no-cache");
	});

	it("una oferta vigente muestra el precio normal tachado, la etiqueta y priceValidUntil", async () => {
		await sql(
			"UPDATE products SET sale_price_clp = 900000, sale_from = ?, sale_to = ? WHERE slug = 'hormigonera-150l-electrica'",
			new Date(Date.now() - 86400000).toISOString(),
			"2099-01-01T03:00:00.000Z",
		);
		const { html } = await pagina("/producto/hormigonera-150l-electrica/");
		expect(html).toContain('<del class="precio-antes">$916.300</del> <ins class="precio-oferta">$900.000</ins>');
		expect(html).toContain("Oferta hasta el 31-12-2098");
		expect(html).toContain('"priceValidUntil":"2098-12-31"');
		// y en la tienda
		expect((await pagina("/tienda/")).html).toContain('<ins class="precio-oferta">$900.000</ins>');
	});

	it("una oferta programada para el futuro todavía no se muestra", async () => {
		await sql("UPDATE products SET sale_price_clp = 1, sale_from = '2099-01-01T00:00:00.000Z' WHERE slug = 'molde-placa'");
		const { html } = await pagina("/producto/molde-placa/");
		expect(html).toContain(">$333.200</span>");
		expect(html).not.toContain("precio-oferta");
	});

	it("agotado: etiqueta y OutOfStock", async () => {
		await sql("UPDATE products SET sold_out = 1 WHERE slug = 'molde-poste'");
		const { html } = await pagina("/producto/molde-poste/");
		expect(html).toContain('class="etiqueta etiqueta-agotado">Agotado</span>');
		expect(html).toContain("https://schema.org/OutOfStock");
	});

	it("oculto: la ficha da 404 y desaparece de la tienda, su categoría y los relacionados", async () => {
		await sql("UPDATE products SET visible = 0 WHERE slug = 'trompo-eco-150l'");
		const ficha = await pagina("/producto/trompo-eco-150l/");
		expect(ficha.r.status).toBe(404);
		expect(ficha.html).toContain("No encontramos esta página");
		for (const ruta of ["/tienda/", "/categoria-producto/betoneras/", "/producto/betonera-150l-electrica/"]) {
			expect((await pagina(ruta)).html, ruta).not.toContain('data-slug="trompo-eco-150l"');
		}
	});

	it("descripción y ficha técnica de D1, con el texto escapado", async () => {
		const id = await env.DB.prepare("SELECT id FROM products WHERE slug = 'cercha-vibradora'").first<number>("id");
		await sql("UPDATE products SET short_desc = ? WHERE id = ?", "Cercha <b>vibradora</b> & más", id);
		await sql("INSERT INTO product_specs (product_id, k, v, sort) VALUES (?, ?, ?, 0)", id, "Largo", "3 m <script>");
		const { html } = await pagina("/producto/cercha-vibradora/");
		expect(html).toContain("Cercha &#60;b&#62;vibradora&#60;/b&#62; &#38; más");
		expect(html).toContain('<th scope="row">Largo</th><td>3 m &#60;script&#62;</td>');
	});

	it("si D1 falla, se sirve la página estática tal cual", async () => {
		const roto = { prepare: () => { throw new Error("D1 caído"); } } as unknown as D1Database;
		const r = await conDatosVivos(new Request(BASE + "/producto/placa-compactadora/"), { ...(env as Entorno), DB: roto });
		expect(r.status).toBe(200);
		expect(await r.text()).toContain(">$1.059.100</span>");
	});

	it("las páginas que no tienen precios no pasan por D1", async () => {
		const { r, html } = await pagina("/politica-de-entrega/");
		expect(r.status).toBe(200);
		expect(html).not.toContain("data-precio=");
	});
});

describe("direcciones antiguas de WordPress", () => {
	it.each(["/producto/wea/", "/producto/wea"])("%s termina en la ficha de la betonera de 130 L", async (ruta) => {
		const { r, html } = await pagina(ruta);
		expect(r.status).toBe(200);
		expect(new URL(r.url).pathname).toBe("/producto/betonera-130l-electrica/");
		expect(html).toContain('data-precio="betonera-130l-electrica"');
	});
	it("/producto/wea/ responde 301", async () => {
		const r = await SELF.fetch(`${BASE}/producto/wea/`, { redirect: "manual" });
		expect(r.status).toBe(301);
		expect(r.headers.get("Location")).toBe("/producto/betonera-130l-electrica/");
	});
});

describe("JSON-LD", () => {
	it("escapa < para que no pueda cerrar el <script>", () => {
		const salida = ldFicha(
			{ p: { name: "</script><b>", slug: "x", short_desc: "", sold_out: 0, sku: null } as never, v: { precio: 2, normal: 2, oferta: false, hasta: null } },
			{ slug: "placas", nombre: "Placas", corto: "Placas" },
			"https://corvimet.cl/a.webp",
		);
		expect(salida).not.toContain("</script>");
		expect(JSON.parse(salida)["@graph"][0].offers.price).toBe(2);
	});
});
