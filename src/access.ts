// Validación del JWT de Cloudflare Access (RS-11, SSD §10.2): defensa en profundidad para /api/admin/*.
// Access ya bloquea en el borde, pero si su aplicación se configurara mal, el Worker igual rechaza.
// Sin ACCESS_TEAM_DOMAIN o ACCESS_AUD rechaza todo (falla cerrado).

import type { Entorno } from "./entorno";

export interface Admin {
	email: string;
}

interface Jwk extends JsonWebKey {
	kid?: string;
}

const CACHE_MS = 60 * 60 * 1000;
let llaves: { dominio: string; hasta: number; porKid: Map<string, CryptoKey> } | null = null;

/** Solo para pruebas: olvida las llaves descargadas. */
export function olvidarLlaves(): void {
	llaves = null;
}

function base64url(texto: string): Uint8Array {
	const b64 = texto.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((texto.length + 3) % 4);
	const bin = atob(b64);
	return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function json<T>(parte: string): T {
	return JSON.parse(new TextDecoder().decode(base64url(parte))) as T;
}

async function cargarLlaves(dominio: string): Promise<Map<string, CryptoKey>> {
	const r = await fetch(`https://${dominio}/cdn-cgi/access/certs`);
	if (!r.ok) throw new Error(`certs de Access: HTTP ${r.status}`);
	const { keys } = (await r.json()) as { keys: Jwk[] };
	const porKid = new Map<string, CryptoKey>();
	for (const k of keys ?? []) {
		if (!k.kid || k.kty !== "RSA") continue;
		porKid.set(
			k.kid,
			await crypto.subtle.importKey("jwk", k, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]),
		);
	}
	llaves = { dominio, hasta: Date.now() + CACHE_MS, porKid };
	return porKid;
}

async function llave(dominio: string, kid: string): Promise<CryptoKey | undefined> {
	if (llaves && llaves.dominio === dominio && llaves.hasta > Date.now() && llaves.porKid.has(kid)) {
		return llaves.porKid.get(kid);
	}
	// Llave desconocida o caché vencida: Access rota sus llaves, se vuelven a descargar una vez.
	return (await cargarLlaves(dominio)).get(kid);
}

export async function validarAccess(request: Request, env: Entorno): Promise<Admin | null> {
	const url = new URL(request.url);
	// Solo desarrollo local: ADMIN_DEV_EMAIL vive en .dev.vars (nunca en wrangler.jsonc) y además
	// exige que la petición llegue a localhost, cosa que en Cloudflare no puede pasar.
	if (env.ADMIN_DEV_EMAIL && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
		return { email: env.ADMIN_DEV_EMAIL };
	}
	const dominio = env.ACCESS_TEAM_DOMAIN;
	const aud = env.ACCESS_AUD;
	if (!dominio || !aud) return null;

	const token = request.headers.get("Cf-Access-Jwt-Assertion");
	if (!token) return null;
	const partes = token.split(".");
	if (partes.length !== 3) return null;
	try {
		const cabecera = json<{ alg?: string; kid?: string }>(partes[0]);
		if (cabecera.alg !== "RS256" || !cabecera.kid) return null;
		const k = await llave(dominio, cabecera.kid);
		if (!k) return null;
		const valida = await crypto.subtle.verify(
			"RSASSA-PKCS1-v1_5",
			k,
			base64url(partes[2]),
			new TextEncoder().encode(`${partes[0]}.${partes[1]}`),
		);
		if (!valida) return null;
		const datos = json<{ iss?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string }>(
			partes[1],
		);
		const ahora = Math.floor(Date.now() / 1000);
		const audiencias = Array.isArray(datos.aud) ? datos.aud : [datos.aud];
		if (datos.iss !== `https://${dominio}`) return null;
		if (!audiencias.includes(aud)) return null;
		if (typeof datos.exp !== "number" || datos.exp <= ahora) return null;
		if (typeof datos.nbf === "number" && datos.nbf > ahora + 60) return null;
		if (typeof datos.email !== "string" || !datos.email.includes("@")) return null;
		return { email: datos.email.toLowerCase() };
	} catch (e) {
		console.log(JSON.stringify({ evento: "access_error", mensaje: e instanceof Error ? e.message : "?" }));
		return null;
	}
}
