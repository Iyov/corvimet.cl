import { env, SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { llenar, normalizar } from "../src/plantillas";

const BASE = "https://prueba.corvimet.workers.dev";

beforeEach(() => {
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

/** Separa el JSON-LD (se compara como datos) del resto del HTML. */
function partes(html: string) {
	const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "null";
	return { resto: html.replace(ld, ""), ld: JSON.parse(ld.replace(/<\\\//g, "</")) };
}

const estatica = async (ruta: string) => (await env.ASSETS.fetch(new Request(BASE + ruta))).text();

describe("plantillas del Worker", () => {
	it("con los datos de la carga inicial, cada ficha armada es igual a la estática", async () => {
		const { results } = await env.DB.prepare("SELECT slug FROM products").all<{ slug: string }>();
		expect(results.length).toBe(18);
		for (const { slug } of results) {
			const ruta = `/producto/${slug}/`;
			const viva = partes(await (await SELF.fetch(BASE + ruta)).text());
			const fija = partes(await estatica(ruta));
			expect(viva.resto, ruta).toBe(fija.resto);
			expect(viva.ld, ruta).toEqual(fija.ld);
		}
	});

	it("la tienda, las categorías y la portada quedan iguales a las estáticas", async () => {
		for (const ruta of ["/", "/tienda/", "/categoria-producto/betoneras/", "/categoria-producto/hormigon/", "/categoria-producto/placas/"]) {
			expect(await (await SELF.fetch(BASE + ruta)).text(), ruta).toBe(await estatica(ruta));
		}
	});

	it("las plantillas no se ven desde afuera", async () => {
		for (const archivo of ["producto.tpl", "tarjeta.tpl", "catalogo.json"]) {
			const r = await SELF.fetch(`${BASE}/_plantillas/${archivo}`);
			expect(r.status).toBe(404);
			expect(await r.text()).not.toContain("{{");
		}
	});

	it("llenar escapa el texto, codifica la URL y no expande marcas dentro de los valores", () => {
		const t = "<h1>{{nombre}}</h1>{{foto_html}}<a href=\"?t=%7B%7Bnombre%7D%7D\">";
		expect(llenar(t, { nombre: 'A & "B" {{foto_html}}', foto_html: "<img>" })).toBe(
			'<h1>A &#38; &#34;B&#34; {{foto_html}}</h1><img><a href="?t=A%20%26%20%22B%22%20%7B%7Bfoto_html%7D%7D">',
		);
	});

	it("normalizar quita tildes como diseno.py", () => {
		expect(normalizar("Betonera ELÉCTRICA Ñandú")).toBe("betonera electrica nandu");
	});
});
