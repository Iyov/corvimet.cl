// Tienda en línea (etapa 5, RT-01 a RT-09; SSD §8 y §9.1).
//   POST /api/carrito             precios vigentes de lo que hay en el carrito
//   POST /api/compra              crea el pedido y el pago en Flow, y devuelve a dónde enviar al comprador
//   POST /api/flow/confirmacion   aviso de Flow (urlConfirmation), que se verifica con sincronizarPago()
//   GET  /api/pedido?token=       estado guardado, para la página de resultado
//   /pedido/resultado/            retorno del comprador (Flow lo envía por POST); no cambia ningún pedido

import { conCabeceras, json } from "./cabeceras";
import { listarProductos } from "./catalogo";
import { CONTROL, CORREO, TELEFONO } from "./contacto";
import { enviarCorreo, ErrorCorreo } from "./correo";
import type { Entorno } from "./entorno";
import { crearPago, ErrorFlow, estadoPago, esToken, modoPago } from "./flow";
import {
	cambiarEstado,
	type Comprador,
	crearPedido,
	guardarPago,
	type Item,
	itemsDe,
	type Linea,
	marcarRevision,
	type Pedido,
	pedidoPorToken,
} from "./pedidos";
import { formatoClp, precioVigente } from "./precio";
import { normalizarRut } from "./rut";
import { dentroDelLimite, leerConLimite, mismoOrigen, tipoContenido } from "./solicitud";
import { validarTurnstile } from "./turnstile";

const TAMANO_MAXIMO = 16 * 1024;
const MAXIMO_LINEAS = 30;
const MAXIMO_CANTIDAD = 99;
const VENCE_SEGUNDOS = 3600;
const DOMINIO_WA = "https://wa.me/56941058461";

const registrar = (evento: string, datos: Record<string, unknown> = {}) => console.log(JSON.stringify({ evento, ...datos }));

// ---------------------------------------------------------------- carrito

interface Pedida {
	slug: string;
	cantidad: number;
}

/** [{slug, cantidad}] sin repetidos, o null si el formato no es válido. Cualquier precio enviado se ignora. */
export function leerItems(v: unknown): Pedida[] | null {
	if (!Array.isArray(v) || v.length > MAXIMO_LINEAS) return null;
	const porSlug = new Map<string, number>();
	for (const x of v) {
		const { slug, cantidad } = (x ?? {}) as Record<string, unknown>;
		if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
		if (!Number.isInteger(cantidad) || (cantidad as number) < 1) return null;
		const suma = (porSlug.get(slug) ?? 0) + (cantidad as number);
		if (suma > MAXIMO_CANTIDAD) return null;
		porSlug.set(slug, suma);
	}
	return [...porSlug].map(([slug, cantidad]) => ({ slug, cantidad }));
}

export interface Cotizacion {
	lineas: Linea[];
	no_disponibles: { slug: string; nombre: string | null; motivo: "agotado" | "retirado" }[];
	subtotal: number;
	despacho: { modo: "coordinar"; monto: number };
	total: number;
}

/** Recalcula todo desde D1 con la función única de precio vigente (RT-04). */
export async function cotizar(env: Entorno, items: Pedida[]): Promise<Cotizacion> {
	const catalogo = new Map((await listarProductos(env.DB)).map((p) => [p.slug, p]));
	const ahora = new Date();
	const lineas: Linea[] = [];
	const no_disponibles: Cotizacion["no_disponibles"] = [];
	for (const { slug, cantidad } of items) {
		const p = catalogo.get(slug);
		if (!p?.visible) no_disponibles.push({ slug, nombre: null, motivo: "retirado" });
		else if (p.sold_out) no_disponibles.push({ slug, nombre: p.name, motivo: "agotado" });
		else lineas.push({ id: p.id, slug, nombre: p.name, precio: precioVigente(p, ahora).precio, cantidad });
	}
	const subtotal = lineas.reduce((s, l) => s + l.precio * l.cantidad, 0);
	// Despacho (RT-07): "a coordinar" hasta tener las reglas del cliente; no se cobra ni se promete gratis.
	const despacho = { modo: "coordinar" as const, monto: 0 };
	return { lineas, no_disponibles, subtotal, despacho, total: subtotal + despacho.monto };
}

const vistaCotizacion = (c: Cotizacion) => ({ ...c, lineas: c.lineas.map(({ id: _id, ...l }) => l) });

// ---------------------------------------------------------------- compra

export type ErroresCompra = Partial<Record<keyof Comprador, string>>;

export function validarComprador(c: Record<string, unknown>): { datos: Comprador; errores: ErroresCompra } {
	const linea = (k: string) => (typeof c[k] === "string" ? (c[k] as string).replace(/\s+/g, " ").trim() : "");
	const datos: Comprador = {
		nombre: linea("nombre"),
		rut: normalizarRut(linea("rut")) ?? "",
		email: linea("email"),
		telefono: linea("telefono"),
		direccion: linea("direccion"),
	};
	const errores: ErroresCompra = {};
	if (datos.nombre.length < 2 || datos.nombre.length > 100 || CONTROL.test(datos.nombre)) {
		errores.nombre = "Escribe tu nombre o razón social (2 a 100 caracteres).";
	}
	if (!datos.rut) errores.rut = "El RUT no es válido. Revisa el número y el dígito verificador.";
	if (datos.email.length > 254 || !CORREO.test(datos.email) || CONTROL.test(datos.email)) {
		errores.email = "Escribe un correo válido.";
	}
	if (!TELEFONO.test(datos.telefono)) errores.telefono = "Escribe un teléfono válido (solo números, espacios y +).";
	if (datos.direccion.length < 8 || datos.direccion.length > 200 || CONTROL.test(datos.direccion)) {
		errores.direccion = "Escribe la dirección con calle, número, comuna y región (8 a 200 caracteres).";
	}
	return { datos, errores };
}

async function leerJson(request: Request): Promise<Record<string, unknown> | Response> {
	if (request.method !== "POST") return json({ ok: false, error: "metodo" }, 405, { Allow: "POST" });
	if (!mismoOrigen(request)) return json({ ok: false, error: "origen" }, 403);
	if (tipoContenido(request) !== "application/json") return json({ ok: false, error: "tipo" }, 415);
	const cuerpo = await leerConLimite(request, TAMANO_MAXIMO);
	if (!cuerpo) return json({ ok: false, error: "tamano" }, 413);
	try {
		const v = JSON.parse(new TextDecoder().decode(cuerpo)) as unknown;
		if (typeof v === "object" && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
	} catch {
		// cae al error común
	}
	return json({ ok: false, error: "datos" }, 400);
}

const limite = () => json({ ok: false, error: "limite" }, 429, { "Retry-After": "60" });
const ipDe = (request: Request) => request.headers.get("CF-Connecting-IP");

async function carrito(request: Request, env: Entorno): Promise<Response> {
	const cuerpo = await leerJson(request);
	if (cuerpo instanceof Response) return cuerpo;
	if (!(await dentroDelLimite(env.CARRITO_LIMITER, `carrito:${ipDe(request) ?? "sin-ip"}`))) return limite();
	const items = leerItems(cuerpo.items);
	if (!items) return json({ ok: false, error: "datos" }, 400);
	return json({ ok: true, pago: modoPago(env), carrito: vistaCotizacion(await cotizar(env, items)) });
}

async function compra(request: Request, env: Entorno): Promise<Response> {
	const cuerpo = await leerJson(request);
	if (cuerpo instanceof Response) return cuerpo;
	const ip = ipDe(request);
	if (!(await dentroDelLimite(env.COMPRA_LIMITER, `compra:${ip ?? "sin-ip"}`))) return limite();
	if (modoPago(env) === "no" || !env.TURNSTILE_SECRET) {
		registrar("compra_sin_configuracion");
		return json({ ok: false, error: "configuracion" }, 503);
	}

	const items = leerItems(cuerpo.items);
	if (!items?.length) return json({ ok: false, error: "carrito" }, 400);
	const { datos, errores } = validarComprador(cuerpo);
	if (Object.keys(errores).length) return json({ ok: false, error: "datos", campos: errores }, 400);

	const verificacion = await validarTurnstile(env.TURNSTILE_SECRET, String(cuerpo.turnstile ?? ""), ip);
	if (!verificacion.ok) {
		registrar("turnstile_rechazado", { codigos: verificacion.codigos });
		return json({ ok: false, error: "verificacion" }, 403);
	}

	// total_visto solo sirve para avisar que algo cambió (RT-09): lo que se cobra sale siempre de D1.
	const c = await cotizar(env, items);
	if (c.no_disponibles.length || c.total !== cuerpo.total_visto) {
		return json({ ok: false, error: "cambio", pago: modoPago(env), carrito: vistaCotizacion(c) }, 409);
	}

	const numero = await crearPedido(env.DB, datos, c.lineas, c.subtotal, c.despacho.monto);
	const { origin } = new URL(request.url);
	try {
		const pago = await crearPago(env, {
			pedido: numero,
			asunto: `Pedido ${numero} en Corvimet`,
			monto: c.total,
			email: datos.email,
			urlConfirmacion: `${origin}/api/flow/confirmacion`,
			urlRetorno: `${origin}/pedido/resultado/`,
			vence: VENCE_SEGUNDOS,
		});
		// El token se guarda antes de enviar al comprador a pagar: la confirmación siempre encuentra el pedido.
		await guardarPago(env.DB, numero, pago.token, pago.orden);
		registrar("pedido_creado", { pedido: numero });
		return json({ ok: true, destino: pago.destino });
	} catch (e) {
		await cambiarEstado(env.DB, numero, ["pendiente_pago"], "anulado", "sistema");
		registrar("pago_no_creado", { pedido: numero, codigo: e instanceof ErrorFlow ? e.codigo : "INTERNO" });
		if (e instanceof ErrorFlow) return json({ ok: false, error: "pago" }, 502);
		throw e;
	}
}

// ---------------------------------------------------------------- confirmación de Flow

function detalle(items: Item[], p: Pedido): string[] {
	return [
		...items.map((i) => `- ${i.qty} x ${i.name}: ${formatoClp(i.unit_price_clp * i.qty)}`),
		"",
		`Total pagado: ${formatoClp(p.total_clp)}`,
		"Despacho: a coordinar (no incluido en el total).",
	];
}

async function avisarPago(env: Entorno, p: Pedido): Promise<void> {
	const items = await itemsDe(env.DB, p.id);
	const correos = [
		{
			tipo: "pedido_aviso" as const,
			para: env.NOTIFY_EMAIL,
			responderA: p.email,
			asunto: `Pedido pagado ${p.commerce_order}: ${formatoClp(p.total_clp)}`,
			texto: [
				`Flow confirmó el pago del pedido ${p.commerce_order}.`,
				"",
				...detalle(items, p),
				"",
				`Nombre: ${p.name}`,
				`RUT: ${p.rut}`,
				`Correo: ${p.email}`,
				`Teléfono: ${p.phone}`,
				`WhatsApp: https://wa.me/${numeroWhatsapp(p.phone)}`,
				`Dirección: ${p.address}`,
				"",
				"El pedido está en el mantenedor, en la pestaña Pedidos.",
			].join("\n"),
		},
		{
			tipo: "pedido_comprador" as const,
			para: p.email,
			responderA: env.NOTIFY_EMAIL,
			asunto: `Recibimos tu pago - Pedido ${p.commerce_order}`,
			texto: [
				"Hola:",
				"",
				`Recibimos el pago de tu pedido ${p.commerce_order}. ¡Gracias por tu compra!`,
				"",
				...detalle(items, p),
				"",
				"Fabricamos a pedido, en 3 a 5 días hábiles. Te contactaremos para coordinar el despacho.",
				"",
				`Si tienes dudas, responde este correo o escríbenos por WhatsApp: ${DOMINIO_WA}`,
				"",
				"Corvimet",
				"Camino Los Talaveras 46, Maipú",
				"https://corvimet.cl",
			].join("\n"),
		},
	];
	for (const c of correos) {
		try {
			await enviarCorreo(env, c);
		} catch (e) {
			// El pago ya está guardado: un correo que falla no puede deshacerlo (enviarCorreo deja el registro).
			if (!(e instanceof ErrorCorreo)) throw e;
		}
	}
}

/** "9 1234 5678" o "+56 9 1234 5678" → "56912345678". */
export function numeroWhatsapp(telefono: string): string {
	const n = telefono.replace(/\D/g, "");
	return n.length === 9 ? `56${n}` : n;
}

async function confirmacion(request: Request, env: Entorno): Promise<Response> {
	if (request.method !== "POST") return json({ ok: false, error: "metodo" }, 405, { Allow: "POST" });
	const token = await tokenDelCuerpo(request);
	if (!token) return json({ ok: false, error: "datos" }, 400);
	// Por token y no por IP: todos los avisos legítimos llegan desde las mismas direcciones de Flow.
	if (!(await dentroDelLimite(env.CARRITO_LIMITER, `confirmacion:${token}`))) return limite();
	const p = await pedidoPorToken(env.DB, token);
	if (!p) return json({ ok: false, error: "no_encontrado" }, 404);

	try {
		await sincronizarPago(env, p, "flow");
	} catch (e) {
		if (!(e instanceof ErrorFlow)) throw e;
		return json({ ok: false, error: "flow" }, 502);
	}
	return json({ ok: true });
}

/**
 * Pregunta el resultado a Flow con una consulta firmada y actualiza el pedido (RT-02). Es el único código que
 * marca un pedido como pagado; lo usan el aviso de Flow y el botón "Consultar en Flow" del mantenedor.
 * Lanza ErrorFlow si Flow no responde. Devuelve el estado informado por Flow, o "revision" si los datos no coinciden.
 */
export async function sincronizarPago(env: Entorno, p: Pedido, actor: string): Promise<number | "revision"> {
	let pago;
	try {
		pago = await estadoPago(env, p.flow_token ?? "");
	} catch (e) {
		if (e instanceof ErrorFlow) registrar("consulta_flow_fallida", { pedido: p.commerce_order, codigo: e.codigo });
		throw e;
	}
	if (pago.pedido !== p.commerce_order || pago.monto !== p.total_clp || pago.moneda !== "CLP") {
		await marcarRevision(env.DB, p, `Flow informó pedido ${pago.pedido}, monto ${pago.monto} ${pago.moneda} (estado ${pago.estado})`, actor);
		registrar("pago_en_revision", { pedido: p.commerce_order });
		return "revision";
	}
	if (pago.estado === 2) {
		// También desde rechazado o anulado: si Flow cobró, el pedido está pagado.
		if (await cambiarEstado(env.DB, p.commerce_order, ["pendiente_pago", "rechazado", "anulado"], "pagado", actor)) {
			registrar("pedido_pagado", { pedido: p.commerce_order });
			await avisarPago(env, p);
		}
	} else if (pago.estado === 3) {
		await cambiarEstado(env.DB, p.commerce_order, ["pendiente_pago"], "rechazado", actor);
	} else if (pago.estado === 4) {
		await cambiarEstado(env.DB, p.commerce_order, ["pendiente_pago", "rechazado"], "anulado", actor);
	}
	return pago.estado;
}

async function tokenDelCuerpo(request: Request): Promise<string | null> {
	if (tipoContenido(request) !== "application/x-www-form-urlencoded") return null;
	const cuerpo = await leerConLimite(request, 2048);
	const token = cuerpo && new URLSearchParams(new TextDecoder().decode(cuerpo)).get("token");
	return esToken(token) ? token : null;
}

// ---------------------------------------------------------------- resultado

/** Sin datos personales: quien tenga el enlace solo ve el número, el estado y lo comprado. */
async function pedido(request: Request, env: Entorno): Promise<Response> {
	if (request.method !== "GET") return json({ ok: false, error: "metodo" }, 405, { Allow: "GET" });
	if (!(await dentroDelLimite(env.CARRITO_LIMITER, `pedido:${ipDe(request) ?? "sin-ip"}`))) return limite();
	const token = new URL(request.url).searchParams.get("token");
	const p = esToken(token) ? await pedidoPorToken(env.DB, token) : null;
	if (!p) return json({ ok: false, error: "no_encontrado" }, 404);
	return json({
		ok: true,
		pedido: {
			numero: p.commerce_order,
			estado: p.status,
			revision: p.review !== null,
			total: p.total_clp,
			items: (await itemsDe(env.DB, p.id)).map((i) => ({ nombre: i.name, cantidad: i.qty, precio: i.unit_price_clp })),
		},
		correo: env.EMAIL_MODE === "real",
		prueba: modoPago(env) !== "real",
	});
}

/** Flow devuelve al comprador por POST con el token; se pasa a GET para que recargar no reenvíe el formulario. */
export async function manejarRetorno(request: Request, env: Entorno): Promise<Response> {
	if (request.method === "POST") {
		const token = await tokenDelCuerpo(request);
		const destino = "/pedido/resultado/" + (token ? `?token=${encodeURIComponent(token)}` : "");
		return conCabeceras(new Response(null, { status: 303, headers: { Location: destino } }));
	}
	return env.ASSETS.fetch(request);
}

export async function manejarTienda(request: Request, env: Entorno, pathname: string): Promise<Response | null> {
	switch (pathname) {
		case "/api/carrito":
			return carrito(request, env);
		case "/api/compra":
			return compra(request, env);
		case "/api/flow/confirmacion":
			return confirmacion(request, env);
		case "/api/pedido":
			return pedido(request, env);
		default:
			return null;
	}
}
