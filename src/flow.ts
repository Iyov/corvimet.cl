// Cliente de la API de Flow (https://developers.flow.cl/api): firma, crear pago y consultar su estado.
// Los datos de la tarjeta nunca pasan por aquí: el comprador paga en la página de Flow.

import type { Entorno } from "./entorno";

/** Flow espera la respuesta de urlConfirmation en menos de 15 s: la consulta debe terminar antes. */
const ESPERA_MS = 9000;

export class ErrorFlow extends Error {
	constructor(public codigo: string) {
		super(`Flow: ${codigo}`);
	}
}

export type ModoPago = "no" | "prueba" | "real";

/** "no": faltan las claves. "real" solo con la API de producción; cualquier otra base es de prueba. */
export function modoPago(env: Entorno): ModoPago {
	if (!env.FLOW_API_KEY || !env.FLOW_SECRET_KEY || !env.FLOW_API_BASE) return "no";
	return new URL(env.FLOW_API_BASE).hostname === "www.flow.cl" ? "real" : "prueba";
}

/** HMAC-SHA256 (hex) de los parámetros ordenados por nombre y concatenados como nombre + valor. */
export async function firmar(parametros: Record<string, string>, secreto: string): Promise<string> {
	const texto = Object.keys(parametros)
		.sort()
		.map((k) => k + parametros[k])
		.join("");
	const utf8 = new TextEncoder();
	const llave = await crypto.subtle.importKey("raw", utf8.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const firma = new Uint8Array(await crypto.subtle.sign("HMAC", llave, utf8.encode(texto)));
	return Array.from(firma, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function llamar(env: Entorno, metodo: "GET" | "POST", servicio: string, datos: Record<string, string>) {
	if (modoPago(env) === "no") throw new ErrorFlow("SIN_CLAVES");
	const parametros: Record<string, string> = { ...datos, apiKey: env.FLOW_API_KEY as string };
	const cuerpo = new URLSearchParams({ ...parametros, s: await firmar(parametros, env.FLOW_SECRET_KEY as string) });
	const url = `${env.FLOW_API_BASE}/${servicio}`;
	let r: Response;
	let json: unknown;
	try {
		r = await fetch(metodo === "GET" ? `${url}?${cuerpo}` : url, {
			method: metodo,
			...(metodo === "POST" ? { body: cuerpo } : {}),
			signal: AbortSignal.timeout(ESPERA_MS),
		});
		json = await r.json();
	} catch {
		throw new ErrorFlow("SIN_RESPUESTA");
	}
	if (!r.ok || typeof json !== "object" || json === null) throw new ErrorFlow(`HTTP_${r.status}`);
	return json as Record<string, unknown>;
}

export interface NuevoPago {
	pedido: string;
	asunto: string;
	monto: number;
	email: string;
	urlConfirmacion: string;
	urlRetorno: string;
	/** Segundos hasta que Flow vence la orden. */
	vence: number;
}

export async function crearPago(env: Entorno, p: NuevoPago): Promise<{ destino: string; token: string; orden: number | null }> {
	const r = await llamar(env, "POST", "payment/create", {
		commerceOrder: p.pedido,
		subject: p.asunto,
		currency: "CLP",
		amount: String(p.monto),
		email: p.email,
		urlConfirmation: p.urlConfirmacion,
		urlReturn: p.urlRetorno,
		timeout: String(p.vence),
	});
	const token = typeof r.token === "string" ? r.token : "";
	let destino: URL;
	try {
		destino = new URL(String(r.url));
	} catch {
		throw new ErrorFlow("RESPUESTA_INVALIDA");
	}
	// El comprador solo se envía a Flow (o al mismo servidor de FLOW_API_BASE, en las pruebas locales).
	const deFlow = destino.protocol === "https:" && (destino.hostname === "flow.cl" || destino.hostname.endsWith(".flow.cl"));
	if (!esToken(token) || !(deFlow || destino.origin === new URL(env.FLOW_API_BASE as string).origin)) {
		throw new ErrorFlow("RESPUESTA_INVALIDA");
	}
	destino.searchParams.set("token", token);
	return { destino: destino.href, token, orden: Number.isSafeInteger(r.flowOrder) ? (r.flowOrder as number) : null };
}

export function esToken(t: unknown): t is string {
	return typeof t === "string" && /^[\w-]{16,128}$/.test(t);
}

export interface EstadoPago {
	/** 1 pendiente, 2 pagada, 3 rechazada, 4 anulada. */
	estado: number;
	pedido: string;
	monto: number;
	moneda: string;
}

export async function estadoPago(env: Entorno, token: string): Promise<EstadoPago> {
	const r = await llamar(env, "GET", "payment/getStatus", { token });
	return { estado: Number(r.status), pedido: String(r.commerceOrder), monto: Number(r.amount), moneda: String(r.currency) };
}
