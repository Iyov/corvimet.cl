import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { olvidarLlaves } from "../src/access";
import type { Entorno } from "../src/entorno";
import { firmar, modoPago } from "../src/flow";
import worker from "../src/index";
import { numeroPedido, type Pedido } from "../src/pedidos";
import { normalizarRut } from "../src/rut";
import { leerItems, numeroWhatsapp } from "../src/tienda";
import { simularLlaves, token as jwt } from "./ayuda-access";

const VECTOR = "23a2e1765aa31ff2e0e242d8eb5650ae3302d8089159c3a5c968faa14b3578c8";
const BASE = "https://prueba.corvimet.workers.dev";
const FLOW = "https://sandbox.flow.cl/api";
const SECRETO = "secreto-de-prueba";
const TOKEN = "33373581FC32576FAF33C46FC6454B1FFEBD7E1H";
const PRECIO = 595000; // betonera-130l-electrica en la carga inicial

const permitir = { limit: async () => ({ success: true }) } as unknown as RateLimit;
const negar = { limit: async () => ({ success: false }) } as unknown as RateLimit;
const entorno = (extra: Partial<Entorno> = {}): Entorno => ({
	...env,
	CARRITO_LIMITER: permitir,
	COMPRA_LIMITER: permitir,
	FLOW_API_BASE: FLOW,
	FLOW_API_KEY: "clave-de-prueba",
	FLOW_SECRET_KEY: SECRETO,
	...extra,
});

/** Flow simulado: comprueba la firma de cada llamada y responde lo que diga `flow`. */
let flow: {
	turnstile: boolean;
	crear: () => Response;
	estado: Record<string, unknown> | null;
	creado: URLSearchParams | null;
	consultas: number;
	token: string;
};
let logs: string[];
let n = 0;

beforeEach(() => {
	olvidarLlaves();
	const token = TOKEN + String(++n).padStart(3, "0");
	flow = {
		turnstile: true,
		crear: () => Response.json({ url: "https://sandbox.flow.cl/app/web/pay.php", token, flowOrder: 8765456 }),
		estado: null,
		creado: null,
		consultas: 0,
		token,
	};
	const llaves = simularLlaves().getMockImplementation() as typeof fetch;
	vi.mocked(globalThis.fetch).mockImplementation(async (entrada, init) => {
		const url = entrada instanceof Request ? entrada.url : String(entrada);
		if (url.startsWith("https://challenges.cloudflare.com/")) return Response.json({ success: flow.turnstile });
		if (!url.startsWith(FLOW)) return llaves(entrada, init);
		const p = init?.method === "POST" ? new URLSearchParams(String(init.body)) : new URL(url).searchParams;
		const { s, ...resto } = Object.fromEntries(p);
		expect(s).toBe(await firmar(resto, SECRETO));
		if (url === `${FLOW}/payment/create`) {
			flow.creado = p;
			return flow.crear();
		}
		flow.consultas++;
		return flow.estado ? Response.json(flow.estado) : new Response("caído", { status: 500 });
	});
	logs = [];
	vi.spyOn(console, "log").mockImplementation((m: unknown) => void logs.push(String(m)));
});
afterEach(() => vi.restoreAllMocks());

async function llamar(ruta: string, init: RequestInit = {}, e = entorno()) {
	const r = await worker.fetch(new Request(BASE + ruta, init), e);
	return { r, d: (await r.clone().json().catch(() => ({}))) as Record<string, any> };
}
const post = (ruta: string, cuerpo: unknown, e = entorno(), headers: Record<string, string> = {}) =>
	llamar(ruta, { method: "POST", body: JSON.stringify(cuerpo), headers: { "Content-Type": "application/json", Origin: BASE, ...headers } }, e);

const COMPRA = {
	items: [{ slug: "betonera-130l-electrica", cantidad: 2 }],
	total_visto: PRECIO * 2,
	nombre: "Juana Pérez",
	rut: "12.345.678-5",
	email: "juana@example.com",
	telefono: "9 1234 5678",
	direccion: "Los Robles 123, Rancagua, O'Higgins",
	turnstile: "XXXX.DUMMY.TOKEN.XXXX",
};
const comprar = (extra: Record<string, unknown> = {}, e = entorno()) => post("/api/compra", { ...COMPRA, ...extra }, e);
const confirmar = (token = flow.token, e = entorno()) =>
	llamar("/api/flow/confirmacion", { method: "POST", body: new URLSearchParams({ token }) }, e);
const guardado = (token = flow.token) =>
	env.DB.prepare("SELECT * FROM orders WHERE flow_token = ?").bind(token).first<Pedido>() as Promise<Pedido>;
const pedidos = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM orders").first<{ n: number }>())?.n;
const flowDice = (status: number, extra: Record<string, unknown> = {}) => {
	flow.estado = { status, commerceOrder: flow.creado?.get("commerceOrder"), amount: PRECIO * 2, currency: "CLP", ...extra };
};
const correos = () => logs.map((l) => JSON.parse(l)).filter((l) => l.evento === "correo_simulado").map((l) => l.tipo);

describe("piezas", () => {
	it("firma como la documentación de Flow (vector calculado con otra implementación)", async () => {
		expect(await firmar({ currency: "CLP", apiKey: "XXXX-XXXX-XXXX", amount: "5000" }, SECRETO)).toBe(VECTOR);
	});

	it("valida el RUT con su dígito verificador", () => {
		expect(normalizarRut("12.345.678-5")).toBe("12345678-5");
		expect(normalizarRut(" 012345678 5")).toBe("12345678-5");
		expect(normalizarRut("11111111-1")).toBe("11111111-1");
		expect(normalizarRut("10000013-k")).toBe("10000013-K");
		expect(normalizarRut("1000005-k")).toBe("1000005-K");
		for (const malo of ["12.345.678-4", "12345678", "", "0-0", "abc", "123456789012-3"]) expect(normalizarRut(malo), malo).toBeNull();
	});

	it("junta repetidos y rechaza cantidades o formatos no válidos", () => {
		expect(leerItems([{ slug: "a", cantidad: 1 }, { slug: "a", cantidad: 2, precio: 1 }])).toEqual([{ slug: "a", cantidad: 3 }]);
		for (const malo of [null, {}, [null], [{ slug: "A", cantidad: 1 }], [{ slug: "a", cantidad: 0 }], [{ slug: "a", cantidad: 1.5 }], [{ slug: "a", cantidad: 100 }], [{ slug: "a", cantidad: "1" }]]) {
			expect(leerItems(malo)).toBeNull();
		}
	});

	it("número de pedido legible, modo de pago y WhatsApp del comprador", () => {
		expect(numeroPedido(new Date("2026-12-28T12:00:00Z"))).toMatch(/^CVM-261228-[2-9A-HJKMNP-TV-Z]{6}$/);
		expect(modoPago(entorno())).toBe("prueba");
		expect(modoPago(entorno({ FLOW_API_BASE: "https://www.flow.cl/api" }))).toBe("real");
		expect(modoPago(entorno({ FLOW_SECRET_KEY: "" }))).toBe("no");
		expect(numeroWhatsapp("9 1234 5678")).toBe("56912345678");
		expect(numeroWhatsapp("+56 9 1234 5678")).toBe("56912345678");
	});
});

describe("POST /api/carrito", () => {
	it("cobra el precio de D1 (con oferta vigente) aunque el cliente mande otro", async () => {
		await env.DB.prepare("UPDATE products SET sale_price_clp = 500000 WHERE slug = 'betonera-130l-electrica'").run();
		const { d } = await post("/api/carrito", { items: [{ slug: "betonera-130l-electrica", cantidad: 2, precio: 1 }] });
		await env.DB.prepare("UPDATE products SET sale_price_clp = NULL WHERE slug = 'betonera-130l-electrica'").run();
		expect(d.carrito).toMatchObject({ subtotal: 1000000, total: 1000000, despacho: { modo: "coordinar", monto: 0 } });
		expect(d.pago).toBe("prueba");
	});

	it("separa los productos agotados, ocultos o que ya no existen", async () => {
		await env.DB.prepare("UPDATE products SET sold_out = 1 WHERE slug = 'molde-poste'").run();
		await env.DB.prepare("UPDATE products SET visible = 0 WHERE slug = 'betonera-130l-electrica'").run();
		const { d } = await post("/api/carrito", { items: ["molde-poste", "betonera-130l-electrica", "nada"].map((slug) => ({ slug, cantidad: 1 })) });
		await env.DB.prepare("UPDATE products SET sold_out = 0, visible = 1").run();
		expect(d.carrito.lineas).toEqual([]);
		expect(d.carrito.no_disponibles.map((x: any) => x.motivo)).toEqual(["agotado", "retirado", "retirado"]);
		expect(d.carrito.no_disponibles[1].nombre).toBeNull(); // no revela el nombre de un producto oculto
	});

	it("exige POST, Origin propio y JSON, y respeta el límite", async () => {
		expect((await llamar("/api/carrito")).r.status).toBe(405);
		expect((await post("/api/carrito", { items: [] }, entorno(), { Origin: "https://evil.example" })).r.status).toBe(403);
		expect((await post("/api/carrito", { items: [] }, entorno(), { "Content-Type": "text/plain" })).r.status).toBe(415);
		expect((await post("/api/carrito", { items: [], x: "a".repeat(17000) })).r.status).toBe(413);
		expect((await post("/api/carrito", { items: [] }, entorno({ CARRITO_LIMITER: negar }))).r.status).toBe(429);
	});
});

describe("POST /api/compra", () => {
	it("crea el pedido pendiente y el pago en Flow con el monto del servidor", async () => {
		const { r, d } = await comprar();
		expect(r.status).toBe(200);
		expect(d.destino).toBe(`https://sandbox.flow.cl/app/web/pay.php?token=${flow.token}`);
		expect(Object.fromEntries(flow.creado as URLSearchParams)).toMatchObject({
			amount: String(PRECIO * 2),
			currency: "CLP",
			email: "juana@example.com",
			urlConfirmation: `${BASE}/api/flow/confirmacion`,
			urlReturn: `${BASE}/pedido/resultado/`,
		});
		const p = await guardado();
		expect(p).toMatchObject({ status: "pendiente_pago", rut: "12345678-5", total_clp: PRECIO * 2, paid_at: null });
		expect(p.commerce_order).toBe(flow.creado?.get("commerceOrder"));
		expect(logs.join()).not.toMatch(/juana|12345678/i); // logs sin datos personales
	});

	it("si el total visto cambió, avisa con el carrito nuevo y no crea nada", async () => {
		const antes = await pedidos();
		const { r, d } = await comprar({ total_visto: 1 });
		expect(r.status).toBe(409);
		expect(d).toMatchObject({ error: "cambio", carrito: { total: PRECIO * 2 } });
		expect(await pedidos()).toBe(antes);
		expect(flow.creado).toBeNull();
	});

	it("rechaza datos no válidos, carrito vacío, Turnstile fallido y exceso de intentos", async () => {
		const antes = await pedidos();
		const malos = await comprar({ rut: "12.345.678-4", nombre: "", email: "x", telefono: "abc", direccion: "" });
		expect(malos.r.status).toBe(400);
		expect(Object.keys(malos.d.campos).sort()).toEqual(["direccion", "email", "nombre", "rut", "telefono"]);
		expect((await comprar({ items: [] })).d.error).toBe("carrito");
		expect((await comprar({}, entorno({ COMPRA_LIMITER: negar }))).r.status).toBe(429);
		flow.turnstile = false;
		expect((await comprar()).r.status).toBe(403);
		expect(await pedidos()).toBe(antes);
	});

	it("sin claves de Flow no se puede pagar, pero el carrito funciona", async () => {
		const e = entorno({ FLOW_API_KEY: undefined });
		expect((await comprar({}, e)).r.status).toBe(503);
		expect((await post("/api/carrito", { items: COMPRA.items }, e)).d).toMatchObject({ ok: true, pago: "no" });
	});

	it("si Flow falla o responde una dirección ajena, el pedido queda anulado", async () => {
		for (const crear of [
			() => new Response("{}", { status: 400 }),
			() => Response.json({ url: "https://evil.example/pay", token: flow.token }),
			() => Response.json({ url: "https://sandbox.flow.cl.evil.example/pay", token: flow.token }),
		]) {
			flow.crear = crear;
			expect((await comprar()).r.status).toBe(502);
			const ultimo = await env.DB.prepare("SELECT status FROM orders ORDER BY id DESC LIMIT 1").first();
			expect(ultimo).toEqual({ status: "anulado" });
		}
	});
});

describe("confirmación de Flow", () => {
	it("marca pagado una sola vez aunque el aviso llegue repetido y a la vez", async () => {
		await comprar();
		flowDice(2);
		const rs = await Promise.all([confirmar(), confirmar(), confirmar()]);
		expect(rs.map((x) => x.r.status)).toEqual([200, 200, 200]);
		const p = await guardado();
		expect(p.status).toBe("pagado");
		expect(correos()).toEqual(["pedido_aviso", "pedido_comprador"]);
		await confirmar();
		expect((await guardado()).paid_at).toBe(p.paid_at);
		expect(correos()).toHaveLength(2);
		const { results } = await env.DB.prepare("SELECT actor, old_value, new_value FROM audit_log WHERE entity = 'order' AND entity_id = ?").bind(p.commerce_order).all();
		expect(results).toEqual([{ actor: "flow", old_value: "pendiente_pago", new_value: "pagado" }]);
	});

	it("con otro monto, moneda o pedido queda en revisión y no se paga", async () => {
		await comprar();
		for (const extra of [{ amount: 1 }, { currency: "USD" }, { commerceOrder: "CVM-OTRO" }]) {
			flowDice(2, extra);
			expect((await confirmar()).r.status).toBe(200);
			expect(await guardado()).toMatchObject({ status: "pendiente_pago", review: expect.stringContaining("Flow informó") });
		}
		expect(correos()).toEqual([]);
	});

	it("rechazado y luego pagado termina pagado; un aviso tardío no deshace un pago", async () => {
		await comprar();
		flowDice(3);
		await confirmar();
		expect((await guardado()).status).toBe("rechazado");
		flowDice(2);
		await confirmar();
		expect((await guardado()).status).toBe("pagado");
		for (const s of [1, 3, 4]) {
			flowDice(s);
			await confirmar();
			expect((await guardado()).status).toBe("pagado");
		}
	});

	it("token desconocido o mal formado: ni consulta a Flow ni cambia nada", async () => {
		expect((await confirmar("X".repeat(40))).r.status).toBe(404);
		expect((await confirmar("<corto>")).r.status).toBe(400);
		expect(flow.consultas).toBe(0);
	});

	it("si Flow no responde, contesta error y el pedido sigue pendiente", async () => {
		await comprar();
		expect((await confirmar()).r.status).toBe(502);
		expect((await guardado()).status).toBe("pendiente_pago");
	});
});

describe("retorno y resultado", () => {
	it("el retorno por POST pasa a GET y nunca marca el pedido como pagado", async () => {
		await comprar();
		flowDice(2);
		const { r } = await llamar("/pedido/resultado/", { method: "POST", body: new URLSearchParams({ token: flow.token }), headers: { Origin: "https://sandbox.flow.cl" } });
		expect(r.status).toBe(303);
		expect(r.headers.get("Location")).toBe(`/pedido/resultado/?token=${flow.token}`);
		expect(flow.consultas).toBe(0);
		expect((await guardado()).status).toBe("pendiente_pago");
	});

	it("muestra el estado sin datos personales", async () => {
		await comprar();
		const { r, d } = await llamar(`/api/pedido?token=${flow.token}`);
		expect(d.pedido).toMatchObject({ estado: "pendiente_pago", total: PRECIO * 2, items: [{ cantidad: 2, precio: PRECIO }] });
		expect(await r.text()).not.toMatch(/juana|12345678|Robles/i);
		expect((await llamar("/api/pedido?token=" + "Z".repeat(40))).r.status).toBe(404);
	});
});

describe("pedidos en el mantenedor", () => {
	const admin = async (ruta: string, init: RequestInit = {}) =>
		llamar(ruta, { ...init, headers: { "Cf-Access-Jwt-Assertion": await jwt(), "Content-Type": "application/json", Origin: BASE } });
	const mover = (numero: string, estado: string) => admin(`/api/admin/pedidos/${numero}`, { method: "PATCH", body: JSON.stringify({ estado }) });

	it("sin Access no se ven", async () => {
		expect((await llamar("/api/admin/pedidos")).r.status).toBe(403);
	});

	it("no permite marcar como pagado a mano; sí despachar y entregar, con auditoría", async () => {
		await comprar();
		const numero = (await guardado()).commerce_order;
		for (const e of ["pagado", "despachado", "cualquiera"]) expect((await mover(numero, e)).r.status, e).toBe(400);
		flowDice(2);
		await confirmar();
		expect((await mover(numero, "despachado")).d.pedido).toMatchObject({ estado: "despachado", siguientes: ["entregado", "pagado"] });
		expect((await mover(numero, "entregado")).d.pedido.estado).toBe("entregado");
		const { d } = await admin("/api/admin/pedidos?estado=entregado");
		expect(d.pedidos.map((p: any) => p.numero)).toContain(numero);
		expect(d.pedidos.every((p: any) => p.estado === "entregado")).toBe(true);
		const { results } = await env.DB.prepare("SELECT actor, new_value FROM audit_log WHERE entity_id = ? ORDER BY id").bind(numero).all();
		expect(results).toEqual([
			{ actor: "flow", new_value: "pagado" },
			{ actor: "patricio@example.com", new_value: "despachado" },
			{ actor: "patricio@example.com", new_value: "entregado" },
		]);
		expect((await admin("/api/admin/pedidos?estado=x")).r.status).toBe(400);
	});

	const consultar = (numero: string) => admin(`/api/admin/pedidos/${numero}/consultar`, { method: "POST", body: "{}" });

	it("Consultar en Flow recupera un pago sin aviso, una sola vez y con auditoría", async () => {
		await comprar();
		const numero = (await guardado()).commerce_order;
		flowDice(1);
		expect((await consultar(numero)).d).toMatchObject({ flow: 1, pedido: { estado: "pendiente_pago", consultable: true } });
		flowDice(2);
		// El aviso atrasado y el botón a la vez: un solo cambio y un solo par de correos
		const [a] = await Promise.all([consultar(numero), confirmar()]);
		expect(a.r.status).toBe(200);
		expect((await guardado()).status).toBe("pagado");
		expect(correos()).toEqual(["pedido_aviso", "pedido_comprador"]);
		expect((await consultar(numero)).r.status).toBe(409);
		const { results } = await env.DB.prepare("SELECT actor FROM audit_log WHERE entity_id = ?").bind(numero).all<{ actor: string }>();
		expect(results).toHaveLength(1);
		expect(results[0].actor).toMatch(/^flow/);
	});

	it("Consultar en Flow no paga con otro monto ni si Flow no responde, y exige Access, Origin y POST", async () => {
		await comprar();
		const numero = (await guardado()).commerce_order;
		expect((await consultar(numero)).r.status).toBe(502);
		flowDice(2, { amount: 1 });
		expect((await consultar(numero)).d).toMatchObject({ flow: "revision", pedido: { estado: "pendiente_pago" } });
		const { results } = await env.DB.prepare("SELECT actor, field FROM audit_log WHERE entity_id = ?").bind(numero).all();
		expect(results).toEqual([{ actor: "flow (consulta de patricio@example.com)", field: "review" }]);
		const ruta = `/api/admin/pedidos/${numero}/consultar`;
		expect((await post(ruta, {})).r.status).toBe(403);
		expect((await llamar(ruta, { method: "POST", body: "{}", headers: { "Cf-Access-Jwt-Assertion": await jwt(), "Content-Type": "application/json", Origin: "https://evil.example" } })).r.status).toBe(403);
		expect((await admin(ruta)).r.status).toBe(405);
	});
});
