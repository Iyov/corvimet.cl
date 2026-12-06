import { env, SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validarCampos } from "../src/contacto";
import type { Entorno } from "../src/entorno";
import worker from "../src/index";

const BASE = "https://prueba.corvimet.workers.dev";
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function formulario(campos: Record<string, string> = {}): URLSearchParams {
	return new URLSearchParams({
		nombre: "Juan Pérez",
		email: "juan@example.com",
		telefono: "+56 9 1234 5678",
		mensaje: "Quiero cotizar una betonera de 150 litros.",
		"cf-turnstile-response": "XXXX.DUMMY.TOKEN.XXXX",
		sitio_web: "",
		...campos,
	});
}

function peticion(cuerpo: BodyInit | null = formulario(), init: RequestInit = {}, ruta = "/api/contact"): Request {
	const headers = new Headers(init.headers);
	if (!headers.has("Origin")) headers.set("Origin", BASE);
	if (!headers.has("Content-Type") && cuerpo instanceof URLSearchParams) {
		headers.set("Content-Type", "application/x-www-form-urlencoded");
	}
	headers.set("CF-Connecting-IP", "203.0.113.7");
	return new Request(BASE + ruta, { method: "POST", body: cuerpo, ...init, headers });
}

let fetchSpy: ReturnType<typeof vi.spyOn>;
let logs: string[];

function siteverify(exito: boolean) {
	fetchSpy.mockImplementation(async (entrada: RequestInfo | URL) => {
		const url = entrada instanceof Request ? entrada.url : String(entrada);
		if (url === SITEVERIFY) {
			return Response.json({ success: exito, "error-codes": exito ? [] : ["invalid-input-response"] });
		}
		throw new Error(`fetch inesperado: ${url}`);
	});
}

beforeEach(() => {
	fetchSpy = vi.spyOn(globalThis, "fetch");
	siteverify(true);
	logs = [];
	vi.spyOn(console, "log").mockImplementation((m: unknown) => {
		logs.push(String(m));
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

// Por defecto un limitador que siempre permite; el binding real se prueba aparte.
const permitir = { limit: async () => ({ success: true }) } as unknown as RateLimit;
const entorno = (extra: Partial<Entorno> = {}): Entorno => ({ ...env, CONTACT_LIMITER: permitir, ...extra });
const eventos = () => logs.map((l) => JSON.parse(l) as Record<string, unknown>);

describe("POST /api/contact: rechazos", () => {
	it("solo acepta POST", async () => {
		const r = await worker.fetch(new Request(BASE + "/api/contact"), entorno());
		expect(r.status).toBe(405);
		expect(r.headers.get("Allow")).toBe("POST");
	});

	it("exige Origin del mismo sitio", async () => {
		const sinOrigen = new Request(BASE + "/api/contact", {
			method: "POST",
			body: formulario(),
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
		});
		expect((await worker.fetch(sinOrigen, entorno())).status).toBe(403);
		const ajeno = peticion(formulario(), { headers: { Origin: "https://evil.example" } });
		expect((await worker.fetch(ajeno, entorno())).status).toBe(403);
	});

	it("solo acepta formularios (no JSON)", async () => {
		const r = await worker.fetch(
			peticion(JSON.stringify({ nombre: "x" }), { headers: { "Content-Type": "application/json" } }),
			entorno(),
		);
		expect(r.status).toBe(415);
	});

	it("corta cuerpos de más de 16 KB enviados por partes (sin Content-Length)", async () => {
		const parte = new TextEncoder().encode("a".repeat(4096));
		let enviados = 0;
		const flujo = new ReadableStream({
			pull(c) {
				if (enviados++ < 100) c.enqueue(parte);
				else c.close();
			},
		});
		const r = await worker.fetch(
			new Request(BASE + "/api/contact", {
				method: "POST",
				body: flujo,
				headers: { Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" },
			}),
			entorno(),
		);
		expect(r.status).toBe(413);
		expect(enviados).toBeLessThan(100);
	});

	it("rechaza cuerpos de más de 16 KB", async () => {
		const r = await worker.fetch(peticion(formulario({ mensaje: "a".repeat(20_000) })), entorno());
		expect(r.status).toBe(413);
	});

	it("responde 429 cuando se supera el límite por IP", async () => {
		const limitador = { limit: vi.fn(async () => ({ success: false })) } as unknown as RateLimit;
		const r = await worker.fetch(peticion(), entorno({ CONTACT_LIMITER: limitador }));
		expect(r.status).toBe(429);
		expect(limitador.limit).toHaveBeenCalledWith({ key: "contacto:203.0.113.7" });
	});

	it("binding real de Rate Limiting: el sexto envío del minuto desde la misma IP se bloquea", async () => {
		const estados: number[] = [];
		for (let i = 0; i < 6; i++) {
			const p = peticion();
			p.headers.set("CF-Connecting-IP", "198.51.100.23");
			estados.push((await worker.fetch(p, { ...env })).status);
		}
		expect(estados).toEqual([200, 200, 200, 200, 200, 429]);
	});

	it("valida los campos y no consulta Turnstile si hay errores", async () => {
		const r = await worker.fetch(peticion(formulario({ nombre: "", email: "no-es-correo", mensaje: "hi" })), entorno());
		expect(r.status).toBe(400);
		const datos = (await r.json()) as { campos: Record<string, string> };
		expect(Object.keys(datos.campos).sort()).toEqual(["email", "mensaje", "nombre"]);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("rechaza saltos de línea en el nombre (inyección de cabeceras)", async () => {
		const r = await worker.fetch(peticion(formulario({ nombre: "Juan\r\nBcc: otro@example.com" })), entorno());
		expect(r.status).toBe(400);
	});

	it("rechaza si Turnstile no valida", async () => {
		siteverify(false);
		const r = await worker.fetch(peticion(), entorno());
		expect(r.status).toBe(403);
		expect(await r.json()).toMatchObject({ ok: false, error: "verificacion" });
		expect(eventos().some((e) => e.evento === "correo_simulado")).toBe(false);
	});

	it("rechaza un token vacío sin llamar a Siteverify", async () => {
		const r = await worker.fetch(peticion(formulario({ "cf-turnstile-response": "" })), entorno());
		expect(r.status).toBe(403);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("falla de forma explícita si falta TURNSTILE_SECRET", async () => {
		const r = await worker.fetch(peticion(), entorno({ TURNSTILE_SECRET: undefined }));
		expect(r.status).toBe(500);
		expect(await r.json()).toMatchObject({ error: "configuracion" });
	});

	it("el campo trampa responde éxito sin verificar ni enviar", async () => {
		const r = await worker.fetch(peticion(formulario({ sitio_web: "http://spam.example" })), entorno());
		expect(r.status).toBe(200);
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(eventos().some((e) => e.evento === "correo_simulado")).toBe(false);
	});
});

describe("POST /api/contact: envío", () => {
	it("modo simulado: valida Turnstile y registra aviso y confirmación sin datos personales", async () => {
		const r = await worker.fetch(peticion(), entorno());
		expect(r.status).toBe(200);
		expect(await r.json()).toEqual({ ok: true, confirmacion: false, simulado: true });

		const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
		expect(url).toBe(SITEVERIFY);
		const cuerpo = init.body as FormData;
		expect(cuerpo.get("secret")).toBe(env.TURNSTILE_SECRET);
		expect(cuerpo.get("response")).toBe("XXXX.DUMMY.TOKEN.XXXX");
		expect(cuerpo.get("remoteip")).toBe("203.0.113.7");

		const simulados = eventos().filter((e) => e.evento === "correo_simulado").map((e) => e.tipo);
		expect(simulados).toEqual(["aviso", "confirmacion"]);
		expect(logs.join("\n")).not.toMatch(/juan|Pérez|betonera/i);
	});

	it("acepta multipart/form-data (FormData del navegador)", async () => {
		const fd = new FormData();
		for (const [k, v] of formulario()) fd.append(k, v);
		const r = await worker.fetch(peticion(fd), entorno());
		expect(r.status).toBe(200);
	});

	it("modo real: aviso a Corvimet con responder-a del remitente y confirmación sin texto del remitente", async () => {
		const send = vi.fn(async () => ({ messageId: "m1" }));
		const r = await worker.fetch(peticion(), entorno({ EMAIL_MODE: "real", EMAIL: { send } as unknown as SendEmail }));
		expect(r.status).toBe(200);
		expect(await r.json()).toEqual({ ok: true, confirmacion: true, simulado: false });
		expect(send).toHaveBeenCalledTimes(2);

		const [aviso, conf] = send.mock.calls.map((c) => (c as unknown[])[0] as Record<string, unknown>);
		expect(aviso).toMatchObject({
			from: { email: "no-responder@corvimet.cl", name: "Corvimet" },
			to: "corvimet.trompos@gmail.com",
			replyTo: "juan@example.com",
			subject: "Nuevo mensaje de contacto: Juan Pérez",
		});
		expect(aviso.text).toContain("Quiero cotizar una betonera de 150 litros.");

		expect(conf).toMatchObject({ to: "juan@example.com", replyTo: "corvimet.trompos@gmail.com" });
		expect(`${conf.subject}\n${conf.text}`).not.toMatch(/Juan|Pérez|betonera/);
	});

	it("modo real: si falla el aviso responde 502", async () => {
		const send = vi.fn(async () => {
			throw Object.assign(new Error("x"), { code: "E_DELIVERY_FAILED" });
		});
		const r = await worker.fetch(peticion(), entorno({ EMAIL_MODE: "real", EMAIL: { send } as unknown as SendEmail }));
		expect(r.status).toBe(502);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it("modo real: si solo falla la confirmación, el mensaje igual se da por recibido", async () => {
		const send = vi
			.fn()
			.mockResolvedValueOnce({ messageId: "m1" })
			.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "E_RECIPIENT_SUPPRESSED" }));
		const r = await worker.fetch(peticion(), entorno({ EMAIL_MODE: "real", EMAIL: { send } as unknown as SendEmail }));
		expect(r.status).toBe(200);
		expect(await r.json()).toEqual({ ok: true, confirmacion: false, simulado: false });
	});

	it("modo real sin binding EMAIL responde 502", async () => {
		const r = await worker.fetch(peticion(), entorno({ EMAIL_MODE: "real", EMAIL: undefined }));
		expect(r.status).toBe(502);
	});
});

describe("cabeceras y rutas", () => {
	it("las respuestas del Worker llevan las cabeceras de seguridad", async () => {
		const r = await worker.fetch(peticion(), entorno());
		expect(r.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
		expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(r.headers.get("Strict-Transport-Security")).toContain("max-age=");
		expect(r.headers.get("Cache-Control")).toBe("no-store");
		expect(r.headers.get("X-Robots-Tag")).toBe("noindex");
	});

	it("otras rutas /api/* responden 404 JSON", async () => {
		const r = await worker.fetch(peticion(null, { method: "GET" }, "/api/otra"), entorno());
		expect(r.status).toBe(404);
		expect(r.headers.get("Content-Type")).toContain("application/json");
	});

	it("integración: /api/contact llega al Worker y / sigue siendo el sitio estático", async () => {
		const api = await SELF.fetch(BASE + "/api/contact");
		expect(api.status).toBe(405);
		const inicio = await SELF.fetch(BASE + "/");
		expect(inicio.status).toBe(200);
		expect(await inicio.text()).toContain('id="corvimet-contacto"');
	});
});

describe("validarCampos", () => {
	const fd = (c: Record<string, string>) => {
		const f = new FormData();
		for (const [k, v] of Object.entries(c)) f.append(k, v);
		return f;
	};

	it("el teléfono es opcional y se normalizan los saltos de línea del mensaje", () => {
		const { datos, errores } = validarCampos(
			fd({ nombre: " Ana ", email: "ana@example.cl", mensaje: "Hola\r\nnecesito precio" }),
		);
		expect(errores).toEqual({});
		expect(datos.nombre).toBe("Ana");
		expect(datos.mensaje).toBe("Hola\nnecesito precio");
	});

	it("rechaza teléfonos con letras y mensajes con caracteres de control", () => {
		const { errores } = validarCampos(
			fd({ nombre: "Ana", email: "ana@example.cl", telefono: "llámame", mensaje: "hola\u0000mundo" }),
		);
		expect(Object.keys(errores).sort()).toEqual(["mensaje", "telefono"]);
	});
});
