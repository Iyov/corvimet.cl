import { env, SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { olvidarLlaves } from "../src/access";
import { tipoReal } from "../src/fotos";
import worker from "../src/index";
import { simularLlaves, token } from "./ayuda-access";

const BASE = "https://prueba.corvimet.workers.dev";

/** Bytes con firma WebP (RIFF....WEBP) o JPEG, más relleno distinto para cada foto. */
function imagen(tipo: "webp" | "jpg" | "png", relleno: number, largo = 2000): Uint8Array {
	const b = new Uint8Array(largo).fill(relleno);
	if (tipo === "webp") b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
	if (tipo === "jpg") b.set([0xff, 0xd8, 0xff, 0xe0]);
	if (tipo === "png") b.set([0x89, 0x50, 0x4e, 0x47]);
	return b;
}

function formulario(archivos: Record<string, Uint8Array>, campos: Record<string, string> = {}): FormData {
	const f = new FormData();
	f.set("ancho", campos.ancho ?? "1200");
	f.set("alto", campos.alto ?? "900");
	if (campos.alt !== undefined) f.set("alt", campos.alt);
	for (const [k, v] of Object.entries(archivos)) f.set(k, new File([v], `${k}.bin`, { type: "image/webp" }));
	return f;
}

async function llamar(ruta: string, init: RequestInit & { sinToken?: boolean } = {}) {
	const headers = new Headers(init.headers);
	if (!init.sinToken) headers.set("Cf-Access-Jwt-Assertion", await token());
	if (init.method && init.method !== "GET") headers.set("Origin", BASE);
	if (typeof init.body === "string") headers.set("Content-Type", "application/json");
	const r = await worker.fetch(new Request(BASE + ruta, { ...init, headers }), env);
	return { r, d: (await r.json()) as Record<string, any> };
}

const subir = (slug: string, f: FormData) => llamar(`/api/admin/productos/${slug}/fotos`, { method: "POST", body: f });

beforeEach(() => {
	olvidarLlaves();
	simularLlaves();
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("tipo real de la foto", () => {
	it("reconoce WebP y JPEG por sus bytes, no por el nombre", () => {
		expect(tipoReal(imagen("webp", 1))).toBe("webp");
		expect(tipoReal(imagen("jpg", 1))).toBe("jpg");
		expect(tipoReal(imagen("png", 1))).toBeNull();
		expect(tipoReal(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
	});
});

describe("subida de fotos", () => {
	it("sin Access: 403; con JSON en vez de multipart: 415", async () => {
		expect((await llamar("/api/admin/productos/molde-placa/fotos", { method: "POST", body: formulario({ w480: imagen("webp", 1) }), sinToken: true })).r.status).toBe(403);
		expect((await llamar("/api/admin/productos/molde-placa/fotos", { method: "POST", body: "{}" })).r.status).toBe(415);
	});

	it("guarda cada tamaño en R2, la primera queda como principal y se audita", async () => {
		const { r, d } = await subir("molde-placa", formulario({ w480: imagen("webp", 2), w768: imagen("webp", 3), w1200: imagen("webp", 4) }, { alt: "Molde placa visto de frente" }));
		expect(r.status).toBe(201);
		expect(d.fotos).toHaveLength(1);
		expect(d.fotos[0]).toMatchObject({ principal: true, alt: "Molde placa visto de frente", ancho: 1200, alto: 900 });
		expect(d.fotos[0].miniatura).toMatch(/^\/media\/productos\/molde-placa\/[0-9a-f]{16}-480\.webp$/);
		for (const w of [480, 768, 1200]) {
			const clave = d.fotos[0].miniatura.replace("/media/", "").replace("-480.", `-${w}.`);
			const obj = await env.MEDIA.get(clave);
			expect(obj?.httpMetadata?.contentType).toBe("image/webp");
		}
		const audit = await env.DB.prepare("SELECT field, actor FROM audit_log WHERE entity_id = 'molde-placa' ORDER BY id DESC").first();
		expect(audit).toEqual({ field: "foto_subida", actor: "patricio@example.com" });
		// la segunda no reemplaza a la principal; la misma foto otra vez se rechaza
		const otra = await subir("molde-placa", formulario({ w480: imagen("jpg", 5) }, { ancho: "480", alto: "360" }));
		expect(otra.d.fotos.map((f: any) => f.principal)).toEqual([true, false]);
		const repetida = await subir("molde-placa", formulario({ w480: imagen("webp", 2), w768: imagen("webp", 3), w1200: imagen("webp", 4) }));
		expect(repetida.r.status).toBe(409);
	});

	it("rechaza formatos, pesos y tamaños no válidos", async () => {
		const casos: [FormData, string][] = [
			[formulario({ w480: imagen("png", 6) }), "w480"],
			[formulario({ w480: new TextEncoder().encode("<svg onload=alert(1)>") }), "w480"],
			[formulario({ w480: imagen("webp", 7, 2 * 1024 * 1024 + 1) }), "w480"],
			[formulario({ w480: imagen("webp", 8), w768: imagen("jpg", 9) }), "w768"],
			[formulario({ w1600: imagen("webp", 10) }), "w1600"],
			[formulario({ w480: imagen("webp", 11) }, { ancho: "100", alto: "50" }), "tamano"],
			[formulario({ w480: imagen("webp", 12) }, { alt: "x".repeat(161) }), "alt"],
			[formulario({}), "archivo"],
		];
		for (const [f, campo] of casos) {
			const { r, d } = await subir("mesa-vibradora", f);
			expect(r.status, campo).toBe(400);
			expect(Object.keys(d.campos), campo).toContain(campo);
		}
		expect((await llamar("/api/admin/productos/mesa-vibradora/fotos")).d.fotos).toHaveLength(0);
	});

	it("cambia la principal, el orden y el texto, y al borrar la principal pasa a la siguiente", async () => {
		await subir("cercha-vibradora", formulario({ w480: imagen("webp", 20) }, { ancho: "480", alto: "360" }));
		const { d } = await subir("cercha-vibradora", formulario({ w480: imagen("webp", 21) }, { ancho: "480", alto: "360" }));
		const [a, b] = d.fotos;
		const ruta = (id: number) => `/api/admin/productos/cercha-vibradora/fotos/${id}`;

		let r = await llamar(ruta(b.id), { method: "PATCH", body: JSON.stringify({ principal: true, alt: "Cercha en obra" }) });
		expect(r.d.fotos[0]).toMatchObject({ id: b.id, principal: true, alt: "Cercha en obra" });

		r = await llamar(ruta(b.id), { method: "PATCH", body: JSON.stringify({ orden: "abajo" }) });
		expect(r.d.fotos.find((f: any) => f.id === b.id).orden).toBe(1);

		expect((await llamar(ruta(a.id), { method: "PATCH", body: JSON.stringify({ principal: false }) })).r.status).toBe(400);

		const clave = b.miniatura.replace("/media/", "");
		r = await llamar(ruta(b.id), { method: "DELETE" });
		expect(r.d.fotos).toEqual([expect.objectContaining({ id: a.id, principal: true })]);
		expect(await env.MEDIA.get(clave)).toBeNull();
		expect((await llamar(ruta(b.id), { method: "DELETE" })).r.status).toBe(404);
	});
});

describe("fotos en el sitio", () => {
	it("/media sirve la foto con tipo, caché inmutable y nosniff; claves extrañas dan 404", async () => {
		const { d } = await subir("placa-compactadora", formulario({ w480: imagen("webp", 30), w768: imagen("webp", 31), w1200: imagen("webp", 32) }));
		const r = await SELF.fetch(BASE + d.fotos[0].miniatura);
		expect(r.status).toBe(200);
		expect(r.headers.get("Content-Type")).toBe("image/webp");
		expect(r.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
		expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
		await r.arrayBuffer();
		for (const ruta of ["/media/productos/x/../../secreto", "/media/otra-cosa.webp", "/media/productos/placa-compactadora/0000000000000000-480.webp"]) {
			const n = await SELF.fetch(BASE + ruta);
			expect(n.status, ruta).toBe(404);
			await n.arrayBuffer();
		}
	});

	it("la foto principal reemplaza a la estática en la ficha, la tienda, og:image y JSON-LD", async () => {
		const { d } = await subir("unidad-motriz-electrica", formulario({ w480: imagen("webp", 40), w768: imagen("webp", 41), w1200: imagen("webp", 42) }, { alt: "Unidad motriz eléctrica" }));
		const base = d.fotos[0].miniatura.replace("-480.webp", "");
		const ficha = await (await SELF.fetch(BASE + "/producto/unidad-motriz-electrica/")).text();
		expect(ficha).toContain(`src="${base}-768.webp" srcset="${base}-480.webp 480w, ${base}-768.webp 768w, ${base}-1200.webp 1200w"`);
		expect(ficha).toContain(`<meta property="og:image" content="https://corvimet.cl${base}-1200.webp">`);
		expect(ficha).toContain(`"image":["https://corvimet.cl${base}-1200.webp"]`);
		const tienda = await (await SELF.fetch(BASE + "/tienda/")).text();
		expect(tienda).toContain(`srcset="${base}-480.webp 480w, ${base}-768.webp 768w"`);
		expect(tienda).toContain('alt="Unidad motriz eléctrica"');
	});
});
