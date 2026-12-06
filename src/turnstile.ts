// Validación del token de Turnstile en el servidor (Siteverify).
// https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const LARGO_MAXIMO_TOKEN = 2048;

export interface ResultadoTurnstile {
	ok: boolean;
	codigos: string[];
}

export async function validarTurnstile(
	secreto: string,
	token: string,
	ip: string | null,
): Promise<ResultadoTurnstile> {
	if (!token || token.length > LARGO_MAXIMO_TOKEN) {
		return { ok: false, codigos: ["missing-input-response"] };
	}
	const cuerpo = new FormData();
	cuerpo.append("secret", secreto);
	cuerpo.append("response", token);
	if (ip) cuerpo.append("remoteip", ip);
	cuerpo.append("idempotency_key", crypto.randomUUID());
	try {
		const r = await fetch(SITEVERIFY, { method: "POST", body: cuerpo });
		if (!r.ok) return { ok: false, codigos: [`http-${r.status}`] };
		const datos = (await r.json()) as { success?: boolean; "error-codes"?: string[] };
		return { ok: datos.success === true, codigos: datos["error-codes"] ?? [] };
	} catch {
		return { ok: false, codigos: ["internal-error"] };
	}
}
