import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { olvidarLlaves } from "../src/access";
import { slugDesde, validarNuevo } from "../src/admin";
import worker from "../src/index";
import { simularLlaves, token } from "./ayuda-access";

const BASE = "https://prueba.corvimet.workers.dev";

async function llamar(ruta: string, init: RequestInit = {}) {
	const headers = new Headers(init.headers);
	headers.set("Cf-Access-Jwt-Assertion", await token());
	if (init.body) headers.set("Content-Type", "application/json");
	if (init.method && init.method !== "GET") headers.set("Origin", BASE);
	const r = await worker.fetch(new Request(BASE + ruta, { ...init, headers }), env);
	return { r, d: (await r.json()) as Record<string, any> };
}

const crear = (cuerpo: unknown) => llamar("/api/admin/productos", { method: "POST", body: JSON.stringify(cuerpo) });
const editar = (slug: string, cuerpo: unknown) =>
	llamar(`/api/admin/productos/${slug}`, { method: "PATCH", body: JSON.stringify(cuerpo) });
const pagina = async (ruta: string) => {
	const r = await worker.fetch(new Request(BASE + ruta, { redirect: "manual" }), env);
	return { r, html: await r.text() };
};

const NUEVO = {
	nombre: "Betonera 300L eléctrica",
	categoria: "betoneras",
	tipo: "Betonera",
	capacidad: 300,
	motor: "electrico",
	precio: 1_250_000,
	descripcion: "Betonera eléctrica de 300 litros para obras medianas.",
	especificaciones: [{ k: "Potencia", v: "2 HP" }],
};

beforeEach(() => {
	olvidarLlaves();
	simularLlaves();
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("crear productos", () => {
	it("la dirección sale del nombre, sin tildes ni símbolos", () => {
		expect(slugDesde("Betonera 300L eléctrica")).toBe("betonera-300l-electrica");
		expect(slugDesde("  Molde ½ (poste) — 2,5 m  ")).toBe("molde-poste-2-5-m");
	});

	it("pide nombre, categoría, precio y descripción", () => {
		const { errores } = validarNuevo({}, [{ id: 1, slug: "betoneras", name: "B" }]);
		expect(Object.keys(errores).sort()).toEqual(["categoria", "descripcion", "nombre", "precio"]);
		expect(validarNuevo({ ...NUEVO, categoria: "no-existe" }, []).errores.categoria).toBeDefined();
		expect(validarNuevo({ ...NUEVO, motor: "diesel" }, [{ id: 1, slug: "betoneras", name: "B" }]).errores.motor).toBeDefined();
		expect(validarNuevo({ ...NUEVO, slug: "Con Mayúsculas" }, [{ id: 1, slug: "betoneras", name: "B" }]).errores.slug).toBeDefined();
	});

	it("crea el producto oculto, con auditoría, y al publicarlo aparece en la ficha, la tienda, su categoría y el sitemap", async () => {
		const { r, d } = await crear(NUEVO);
		expect(r.status).toBe(201);
		expect(d.producto).toMatchObject({ slug: "betonera-300l-electrica", visible: false, capacidad: 300, motor: "electrico" });
		expect(d.producto.especificaciones).toEqual([{ k: "Potencia", v: "2 HP" }]);

		// Oculto mientras se completa: 404 y fuera de la tienda
		expect((await pagina("/producto/betonera-300l-electrica/")).r.status).toBe(404);
		expect((await pagina("/tienda/")).html).not.toContain("betonera-300l-electrica");

		const auditoria = await env.DB.prepare("SELECT field, new_value FROM audit_log WHERE entity_id = 'betonera-300l-electrica'").all();
		expect(auditoria.results).toContainEqual({ field: "creado", new_value: "Betonera 300L eléctrica" });

		expect((await editar("betonera-300l-electrica", { visible: true })).r.status).toBe(200);
		const ficha = await pagina("/producto/betonera-300l-electrica/");
		expect(ficha.r.status).toBe(200);
		expect(ficha.r.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
		expect(ficha.r.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
		expect(ficha.html).toContain("<title>Betonera 300L eléctrica | Corvimet</title>");
		expect(ficha.html).toContain('<link rel="canonical" href="https://corvimet.cl/producto/betonera-300l-electrica/">');
		expect(ficha.html).toContain(">$1.250.000</span>");
		expect(ficha.html).toContain('<th scope="row">Capacidad</th><td>300 litros</td>');
		expect(ficha.html).toContain('<th scope="row">Potencia</th><td>2 HP</td>');
		expect(ficha.html).toContain("Betonera%20300L%20el%C3%A9ctrica");
		expect(ficha.html).toContain("Foto%20pr%C3%B3ximamente"); // sin fotos todavía
		expect(ficha.html).not.toContain("{{");
		expect(ficha.html).toContain('"name":"Betonera 300L eléctrica"');

		for (const ruta of ["/tienda/", "/categoria-producto/betoneras/"]) {
			expect((await pagina(ruta)).html, ruta).toContain('data-slug="betonera-300l-electrica"');
		}
		expect((await pagina("/categoria-producto/placas/")).html).not.toContain("betonera-300l-electrica");
		expect((await pagina("/")).html).toContain('<span data-cuantos="betoneras">12 productos</span>');
		const sitemap = await pagina("/sitemap.xml");
		expect(sitemap.html).toContain("<loc>https://corvimet.cl/producto/betonera-300l-electrica/</loc>");
		expect(sitemap.html).toContain("<loc>https://corvimet.cl/politica-de-entrega/</loc>");
		expect(sitemap.html.match(/\/producto\//g)).toHaveLength(19);
	});

	it("no permite dos productos con la misma dirección", async () => {
		const { r, d } = await crear({ ...NUEVO, slug: "molde-poste" });
		expect(r.status).toBe(409);
		expect(d.campos.slug).toBeDefined();
	});
});

describe("cambiar nombre y dirección", () => {
	it("la dirección antigua redirige con 301, también en cadena, y el historial lo registra", async () => {
		const { r, d } = await editar("molde-poste", { nombre: "Molde para postes", slug: "molde-postes" });
		expect(r.status).toBe(200);
		expect(d.producto).toMatchObject({ slug: "molde-postes", nombre: "Molde para postes" });

		const antigua = await pagina("/producto/molde-poste/");
		expect(antigua.r.status).toBe(301);
		expect(antigua.r.headers.get("Location")).toBe("/producto/molde-postes/");
		const nueva = await pagina("/producto/molde-postes/");
		expect(nueva.r.status).toBe(200);
		expect(nueva.html).toContain("<h1>Molde para postes</h1>");
		expect((await pagina("/tienda/")).html).toContain('href="/producto/molde-postes/"');
		expect((await pagina("/sitemap.xml")).html).not.toContain("/producto/molde-poste/");

		// Segundo cambio: la primera dirección salta directo a la última
		await editar("molde-postes", { slug: "molde-poste-hormigon" });
		expect((await pagina("/producto/molde-poste/")).r.headers.get("Location")).toBe("/producto/molde-poste-hormigon/");
		expect((await pagina("/producto/molde-postes/")).r.headers.get("Location")).toBe("/producto/molde-poste-hormigon/");

		// Volver a la dirección original: deja de redirigir y no queda un ciclo
		await editar("molde-poste-hormigon", { slug: "molde-poste" });
		expect((await pagina("/producto/molde-poste/")).r.status).toBe(200);
		expect((await pagina("/producto/molde-poste-hormigon/")).r.headers.get("Location")).toBe("/producto/molde-poste/");

		const { results } = await env.DB.prepare(
			"SELECT field, old_value, new_value FROM audit_log WHERE field IN ('slug', 'name') ORDER BY id",
		).all();
		expect(results).toEqual([
			{ field: "name", old_value: "Molde poste", new_value: "Molde para postes" },
			{ field: "slug", old_value: "molde-poste", new_value: "molde-postes" },
			{ field: "slug", old_value: "molde-postes", new_value: "molde-poste-hormigon" },
			{ field: "slug", old_value: "molde-poste-hormigon", new_value: "molde-poste" },
		]);
	});

	it("no permite tomar la dirección de otro producto", async () => {
		const { r } = await editar("molde-placa", { slug: "mesa-vibradora" });
		expect(r.status).toBe(409);
		expect((await pagina("/producto/molde-placa/")).r.status).toBe(200);
	});

	it("cambiar la categoría mueve el producto y se audita con el slug de la categoría", async () => {
		await editar("placa-compactadora", { categoria: "hormigon", destacado: true });
		expect((await pagina("/categoria-producto/hormigon/")).html).toContain('data-slug="placa-compactadora"');
		expect((await pagina("/categoria-producto/placas/")).html).not.toContain('data-slug="placa-compactadora"');
		expect((await pagina("/")).html).toContain('<span data-cuantos="placas">0 productos</span>');
		const fila = await env.DB.prepare("SELECT old_value, new_value FROM audit_log WHERE field = 'categoria'").first();
		expect(fila).toEqual({ old_value: "placas", new_value: "hormigon" });
	});

	it("una dirección sin barra final redirige a la con barra", async () => {
		const { r } = await pagina("/producto/molde-placa");
		expect(r.status).toBe(301);
		expect(r.headers.get("Location")).toBe("/producto/molde-placa/");
	});
});
