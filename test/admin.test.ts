import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { olvidarLlaves } from "../src/access";
import worker from "../src/index";
import { simularLlaves, token } from "./ayuda-access";

const BASE = "https://prueba.corvimet.workers.dev";

async function llamar(ruta: string, init: RequestInit & { sinToken?: boolean; email?: string } = {}) {
	const headers = new Headers(init.headers);
	if (!init.sinToken) headers.set("Cf-Access-Jwt-Assertion", await token(init.email ? { email: init.email } : {}));
	if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
	if (init.method && init.method !== "GET" && !headers.has("Origin")) headers.set("Origin", BASE);
	const r = await worker.fetch(new Request(BASE + ruta, { ...init, headers }), env);
	return { r, d: (await r.json()) as Record<string, any> };
}

const editar = (slug: string, cuerpo: unknown, init: RequestInit = {}) =>
	llamar(`/api/admin/productos/${slug}`, { method: "PATCH", body: JSON.stringify(cuerpo), ...init });

beforeEach(() => {
	olvidarLlaves();
	simularLlaves();
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("API del mantenedor: acceso", () => {
	it("sin JWT de Access responde 403 en todas las rutas", async () => {
		for (const ruta of ["/api/admin/yo", "/api/admin/productos", "/api/admin/productos/molde-poste", "/api/admin/historial"]) {
			const { r, d } = await llamar(ruta, { sinToken: true });
			expect(r.status, ruta).toBe(403);
			expect(d.error).toBe("acceso");
		}
		const escritura = await llamar("/api/admin/productos/molde-poste", { method: "PATCH", body: '{"precio":1}', sinToken: true });
		expect(escritura.r.status).toBe(403);
	});

	it("con JWT válido devuelve el correo y el catálogo de 18 productos", async () => {
		expect((await llamar("/api/admin/yo")).d.email).toBe("patricio@example.com");
		const { d } = await llamar("/api/admin/productos");
		expect(d.productos).toHaveLength(18);
		expect(d.productos[0]).toMatchObject({ slug: "betonera-130l-electrica", precio: 595000, vigente: { oferta: false } });
	});

	it("las escrituras exigen Origin del mismo sitio y JSON", async () => {
		expect((await editar("molde-poste", { precio: 1 }, { headers: { Origin: "https://evil.example" } })).r.status).toBe(403);
		const sinJson = await llamar("/api/admin/productos/molde-poste", {
			method: "PATCH",
			body: "precio=1",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
		});
		expect(sinJson.r.status).toBe(415);
	});

	it("las respuestas llevan las cabeceras de seguridad y no se guardan en caché", async () => {
		const { r } = await llamar("/api/admin/yo");
		expect(r.headers.get("Cache-Control")).toBe("no-store");
		expect(r.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
	});
});

describe("API del mantenedor: edición y auditoría", () => {
	it("cambia precio, oferta, estado, descripción y ficha técnica, y audita cada campo", async () => {
		const { r, d } = await editar("hormigonera-200l-electrica", {
			precio: 1050000,
			oferta: { precio: 990000, desde: "2026-12-01T00:00", hasta: "2027-01-05T00:00" },
			agotado: true,
			descripcion: "Hormigonera eléctrica de 200 litros, editada en la prueba.",
			especificaciones: [{ k: "Potencia", v: "2 HP" }, { k: "Voltaje", v: "220 V" }],
		});
		expect(r.status).toBe(200);
		expect(d.producto).toMatchObject({
			precio: 1050000,
			oferta: { precio: 990000, desde: "2026-12-01T00:00", hasta: "2027-01-05T00:00" },
			agotado: true,
			especificaciones: [{ k: "Potencia", v: "2 HP" }, { k: "Voltaje", v: "220 V" }],
		});
		const fila = await env.DB.prepare("SELECT sale_from, sale_to, updated_by FROM products WHERE slug = ?")
			.bind("hormigonera-200l-electrica")
			.first();
		expect(fila).toEqual({ sale_from: "2026-12-01T03:00:00.000Z", sale_to: "2027-01-05T03:00:00.000Z", updated_by: "patricio@example.com" });

		const { d: h } = await llamar("/api/admin/historial");
		const campos = h.historial.filter((x: any) => x.entity_id === "hormigonera-200l-electrica").map((x: any) => x.field).sort();
		expect(campos).toEqual(["price_clp", "sale_from", "sale_price_clp", "sale_to", "short_desc", "sold_out", "specs"]);
		const precio = h.historial.find((x: any) => x.field === "price_clp");
		expect(precio).toMatchObject({ actor: "patricio@example.com", old_value: "1011500", new_value: "1050000" });
	});

	it("si nada cambió, no escribe ni audita", async () => {
		const antes = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log").first<number>("n");
		const { d } = await editar("molde-poste", { precio: 416500, visible: true });
		expect(d.cambios).toBe(0);
		expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log").first<number>("n")).toBe(antes);
	});

	it("quitar la oferta deja los tres campos en null", async () => {
		await editar("molde-placa", { oferta: { precio: 300000, desde: null, hasta: null } });
		const { d } = await editar("molde-placa", { oferta: null });
		expect(d.producto.oferta).toEqual({ precio: null, desde: null, hasta: null });
	});

	it("rechaza datos inválidos sin guardar nada", async () => {
		const casos: [unknown, string][] = [
			[{ precio: 0 }, "precio"],
			[{ precio: 12.5 }, "precio"],
			[{ precio: "100" }, "precio"],
			[{ oferta: { precio: 999999999 } }, "oferta.precio"],
			[{ oferta: { precio: 1, desde: "2027-01-02T00:00", hasta: "2027-01-01T00:00" } }, "oferta.hasta"],
			[{ oferta: { precio: 1, desde: "ayer" } }, "oferta.desde"],
			[{ visible: "sí" }, "visible"],
			[{ descripcion: "corta" }, "descripcion"],
			[{ especificaciones: [{ k: "A", v: "1" }, { k: "a", v: "2" }] }, "especificaciones.1"],
			[{ especificaciones: [{ k: "Línea\nnueva", v: "1" }] }, "especificaciones.0"],
			[{ nombre: "Otro" }, "nombre"],
		];
		for (const [cuerpo, campo] of casos) {
			const { r, d } = await editar("cercha-vibradora", cuerpo);
			expect(r.status, JSON.stringify(cuerpo)).toBe(400);
			expect(Object.keys(d.campos), JSON.stringify(cuerpo)).toContain(campo);
		}
		const { d } = await llamar("/api/admin/productos/cercha-vibradora");
		expect(d.producto.precio).toBe(1547000);
	});

	it("bajar el precio normal por debajo de una oferta existente se rechaza", async () => {
		await editar("mesa-vibradora", { oferta: { precio: 1800000 } });
		const { r, d } = await editar("mesa-vibradora", { precio: 1700000 });
		expect(r.status).toBe(400);
		expect(d.campos.precio).toBeDefined();
	});

	it("rechaza cuerpos que no son JSON o que superan 32 KB", async () => {
		const roto = await llamar("/api/admin/productos/molde-poste", { method: "PATCH", body: "{no es json" });
		expect(roto.r.status).toBe(400);
		const grande = await editar("molde-poste", { descripcion: "x".repeat(40000) });
		expect(grande.r.status).toBe(413);
	});

	it("producto inexistente: 404", async () => {
		expect((await llamar("/api/admin/productos/no-existe")).r.status).toBe(404);
	});

	it("la bitácora no se puede modificar ni borrar", async () => {
		await editar("placa-compactadora", { precio: 1100000 });
		await expect(env.DB.prepare("UPDATE audit_log SET actor = 'otro'").run()).rejects.toThrow(/solo agregar/);
		await expect(env.DB.prepare("DELETE FROM audit_log").run()).rejects.toThrow(/solo agregar/);
	});
});
