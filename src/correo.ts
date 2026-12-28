// Envío de correo del formulario de contacto y de los pedidos.
// EMAIL_MODE = "simulado": no envía nada; deja en el log solo que hubo un envío (sin datos personales).
// EMAIL_MODE = "real": Cloudflare Email Service (binding send_email "EMAIL"), cuando corvimet.cl
// esté en Cloudflare DNS y el dominio esté habilitado para enviar.
// https://developers.cloudflare.com/email-service/api/send-emails/workers-api/

import type { Entorno } from "./entorno";

export interface Correo {
	tipo: "aviso" | "confirmacion" | "pedido_aviso" | "pedido_comprador";
	para: string;
	responderA?: string;
	asunto: string;
	texto: string;
}

export class ErrorCorreo extends Error {
	constructor(public codigo: string) {
		super(`Envío de correo fallido: ${codigo}`);
	}
}

/** Quita saltos de línea y caracteres de control (cabeceras: asunto, nombres). */
export function enUnaLinea(texto: string): string {
	return texto.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}

export async function enviarCorreo(env: Entorno, correo: Correo): Promise<void> {
	if (env.EMAIL_MODE !== "real") {
		console.log(JSON.stringify({ evento: "correo_simulado", tipo: correo.tipo }));
		return;
	}
	if (!env.EMAIL) throw new ErrorCorreo("SIN_BINDING");
	try {
		await env.EMAIL.send({
			from: { email: env.CONTACT_FROM, name: "Corvimet" },
			to: correo.para,
			...(correo.responderA ? { replyTo: correo.responderA } : {}),
			subject: enUnaLinea(correo.asunto),
			text: correo.texto,
		});
	} catch (e) {
		const codigo = (e as { code?: string }).code ?? "DESCONOCIDO";
		console.log(JSON.stringify({ evento: "correo_fallido", tipo: correo.tipo, codigo }));
		throw new ErrorCorreo(codigo);
	}
}
