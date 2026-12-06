// POST /api/contact: formulario de contacto (RF-11, SSD §8).
// Orden: método → Origin → tamaño y tipo → rate limit → campos → Turnstile → correos.

import { json } from "./cabeceras";
import { enUnaLinea, enviarCorreo, ErrorCorreo } from "./correo";
import type { Entorno } from "./entorno";
import { validarTurnstile } from "./turnstile";

const TAMANO_MAXIMO = 16 * 1024;
const TIPOS_ACEPTADOS = ["application/x-www-form-urlencoded", "multipart/form-data"];
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEFONO = /^\+?[\d\s().-]{6,30}$/;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** Lee el cuerpo por partes y se detiene apenas supera el máximo (no depende de Content-Length). */
async function leerConLimite(request: Request, maximo: number): Promise<Uint8Array | null> {
	if (!request.body) return new Uint8Array();
	const lector = request.body.getReader();
	const partes: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await lector.read();
		if (done) break;
		total += value.byteLength;
		if (total > maximo) {
			await lector.cancel();
			return null;
		}
		partes.push(value);
	}
	const cuerpo = new Uint8Array(total);
	let pos = 0;
	for (const p of partes) {
		cuerpo.set(p, pos);
		pos += p.byteLength;
	}
	return cuerpo;
}

export interface DatosContacto {
	nombre: string;
	email: string;
	telefono: string;
	mensaje: string;
}

export type ErroresCampos = Partial<Record<keyof DatosContacto, string>>;

function texto(form: FormData, campo: string): string {
	const v = form.get(campo);
	return typeof v === "string" ? v.trim() : "";
}

export function validarCampos(form: FormData): { datos: DatosContacto; errores: ErroresCampos } {
	const datos: DatosContacto = {
		nombre: texto(form, "nombre"),
		email: texto(form, "email"),
		telefono: texto(form, "telefono"),
		mensaje: texto(form, "mensaje").replace(/\r\n?/g, "\n"),
	};
	const errores: ErroresCampos = {};
	if (datos.nombre.length < 2 || datos.nombre.length > 100 || /[\r\n]/.test(datos.nombre) || CONTROL.test(datos.nombre)) {
		errores.nombre = "Escribe tu nombre (2 a 100 caracteres).";
	}
	if (datos.email.length > 254 || !CORREO.test(datos.email) || CONTROL.test(datos.email)) {
		errores.email = "Escribe un correo válido.";
	}
	if (datos.telefono && !TELEFONO.test(datos.telefono)) {
		errores.telefono = "Escribe un teléfono válido (solo números, espacios y +).";
	}
	if (datos.mensaje.length < 5 || datos.mensaje.length > 3000 || CONTROL.test(datos.mensaje)) {
		errores.mensaje = "Escribe tu mensaje (5 a 3.000 caracteres).";
	}
	return { datos, errores };
}

function aviso(env: Entorno, d: DatosContacto) {
	return {
		tipo: "aviso" as const,
		para: env.NOTIFY_EMAIL,
		responderA: d.email,
		asunto: `Nuevo mensaje de contacto: ${enUnaLinea(d.nombre)}`,
		texto: [
			"Nuevo mensaje desde el formulario de contacto de corvimet.cl.",
			"",
			`Nombre: ${enUnaLinea(d.nombre)}`,
			`Correo: ${d.email}`,
			`Teléfono: ${d.telefono || "(no indicado)"}`,
			"",
			"Mensaje:",
			d.mensaje,
			"",
			"--",
			"Responde a este correo para contestarle directamente.",
		].join("\n"),
	};
}

// La confirmación va a una dirección no verificada: no repite nada de lo que escribió el remitente
// (ni nombre ni mensaje), para que el formulario no sirva para enviar texto arbitrario a terceros.
function confirmacion(env: Entorno, d: DatosContacto) {
	return {
		tipo: "confirmacion" as const,
		para: d.email,
		responderA: env.NOTIFY_EMAIL,
		asunto: "Recibimos tu mensaje - Corvimet",
		texto: [
			"Hola:",
			"",
			"Gracias por escribirnos. Recibimos tu mensaje y te responderemos a la brevedad, en nuestro horario",
			"de atención: lunes a jueves de 8:30 a 17:00 y viernes de 8:30 a 15:00.",
			"",
			"Si necesitas una respuesta más rápida, escríbenos por WhatsApp al +56 9 4105 8461:",
			"https://wa.me/56941058461",
			"",
			"Si no enviaste este mensaje, ignora este correo.",
			"",
			"Corvimet",
			"Camino Los Talaveras 46, Maipú",
			"https://corvimet.cl",
		].join("\n"),
	};
}

export async function manejarContacto(request: Request, env: Entorno): Promise<Response> {
	if (request.method !== "POST") {
		return json({ ok: false, error: "metodo" }, 405, { Allow: "POST" });
	}
	const origen = request.headers.get("Origin");
	if (!origen || origen !== new URL(request.url).origin) {
		return json({ ok: false, error: "origen" }, 403);
	}
	const declarado = request.headers.get("Content-Length");
	if (declarado !== null && Number(declarado) > TAMANO_MAXIMO) {
		return json({ ok: false, error: "tamano" }, 413);
	}
	const tipo = (request.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
	if (!TIPOS_ACEPTADOS.includes(tipo)) {
		return json({ ok: false, error: "tipo" }, 415);
	}
	const ip = request.headers.get("CF-Connecting-IP");
	if (env.CONTACT_LIMITER) {
		const { success } = await env.CONTACT_LIMITER.limit({ key: `contacto:${ip ?? "sin-ip"}` });
		if (!success) return json({ ok: false, error: "limite" }, 429, { "Retry-After": "60" });
	}

	let form: FormData;
	try {
		const cuerpo = await leerConLimite(request, TAMANO_MAXIMO);
		if (!cuerpo) return json({ ok: false, error: "tamano" }, 413);
		form = await new Request(request.url, {
			method: "POST",
			headers: { "Content-Type": request.headers.get("Content-Type") ?? "" },
			body: cuerpo,
		}).formData();
	} catch {
		return json({ ok: false, error: "datos" }, 400);
	}

	// Campo trampa: invisible para las personas. Si viene lleno, se responde como éxito sin enviar nada.
	if (texto(form, "sitio_web")) {
		console.log(JSON.stringify({ evento: "contacto_trampa" }));
		return json({ ok: true });
	}

	const { datos, errores } = validarCampos(form);
	if (Object.keys(errores).length) {
		return json({ ok: false, error: "datos", campos: errores }, 400);
	}

	if (!env.TURNSTILE_SECRET) {
		console.log(JSON.stringify({ evento: "contacto_sin_configuracion", falta: "TURNSTILE_SECRET" }));
		return json({ ok: false, error: "configuracion" }, 500);
	}
	const verificacion = await validarTurnstile(env.TURNSTILE_SECRET, texto(form, "cf-turnstile-response"), ip);
	if (!verificacion.ok) {
		console.log(JSON.stringify({ evento: "turnstile_rechazado", codigos: verificacion.codigos }));
		return json({ ok: false, error: "verificacion" }, 403);
	}

	try {
		await enviarCorreo(env, aviso(env, datos));
	} catch (e) {
		if (e instanceof ErrorCorreo) return json({ ok: false, error: "envio" }, 502);
		throw e;
	}
	// El aviso a Corvimet ya salió: si falla la confirmación, el mensaje igual se recibió.
	let confirmado = true;
	try {
		await enviarCorreo(env, confirmacion(env, datos));
	} catch (e) {
		if (!(e instanceof ErrorCorreo)) throw e;
		confirmado = false;
	}
	console.log(JSON.stringify({ evento: "contacto_enviado", modo: env.EMAIL_MODE, confirmado }));
	const simulado = env.EMAIL_MODE !== "real";
	return json({ ok: true, confirmacion: confirmado && !simulado, simulado });
}
