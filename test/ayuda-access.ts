// Firma JWT de prueba con una llave RSA propia y simula el endpoint de llaves de Access.
import { vi } from "vitest";

export const DOMINIO = "plain-brook-8d73.cloudflareaccess.com";
export const AUD = "aud-de-prueba";
const KID = "llave-1";

const par = (await crypto.subtle.generateKey(
	{ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
	true,
	["sign", "verify"],
)) as CryptoKeyPair;
const otroPar = (await crypto.subtle.generateKey(
	{ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
	true,
	["sign", "verify"],
)) as CryptoKeyPair;
const publica = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: KID, alg: "RS256" };

const b64 = (datos: Uint8Array | string) =>
	btoa(typeof datos === "string" ? datos : String.fromCharCode(...datos))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

export async function token(
	datos: Record<string, unknown> = {},
	opciones: { llave?: "propia" | "otra"; kid?: string; alg?: string } = {},
): Promise<string> {
	const ahora = Math.floor(Date.now() / 1000);
	const cabecera = b64(JSON.stringify({ alg: opciones.alg ?? "RS256", kid: opciones.kid ?? KID, typ: "JWT" }));
	const cuerpo = b64(
		JSON.stringify({ iss: `https://${DOMINIO}`, aud: [AUD], email: "patricio@example.com", exp: ahora + 600, iat: ahora, ...datos }),
	);
	const firma = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		opciones.llave === "otra" ? otroPar.privateKey : par.privateKey,
		new TextEncoder().encode(`${cabecera}.${cuerpo}`),
	);
	return `${cabecera}.${cuerpo}.${b64(new Uint8Array(firma))}`;
}

/** Responde el endpoint de llaves de Access; cualquier otro fetch saliente falla. */
export function simularLlaves() {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada: RequestInfo | URL) => {
		const url = entrada instanceof Request ? entrada.url : String(entrada);
		if (url === `https://${DOMINIO}/cdn-cgi/access/certs`) return Response.json({ keys: [publica] });
		throw new Error(`fetch inesperado: ${url}`);
	});
}
