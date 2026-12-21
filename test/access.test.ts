import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { olvidarLlaves, validarAccess } from "../src/access";
import type { Entorno } from "../src/entorno";
import { AUD, DOMINIO, simularLlaves, token } from "./ayuda-access";

const URL_ADMIN = "https://prueba.corvimet.workers.dev/api/admin/yo";
const conToken = (t: string, url = URL_ADMIN) => new Request(url, { headers: { "Cf-Access-Jwt-Assertion": t } });
const entorno = (extra: Partial<Entorno> = {}): Entorno => ({ ...env, ACCESS_TEAM_DOMAIN: DOMINIO, ACCESS_AUD: AUD, ...extra });

beforeEach(() => {
	olvidarLlaves();
	simularLlaves();
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("JWT de Cloudflare Access", () => {
	it("acepta un token válido y devuelve el correo", async () => {
		expect(await validarAccess(conToken(await token()), entorno())).toEqual({ email: "patricio@example.com" });
	});

	it("acepta aud como texto además de lista", async () => {
		expect(await validarAccess(conToken(await token({ aud: AUD })), entorno())).not.toBeNull();
	});

	it("rechaza sin token, con token mal formado o con otro algoritmo", async () => {
		expect(await validarAccess(new Request(URL_ADMIN), entorno())).toBeNull();
		expect(await validarAccess(conToken("a.b"), entorno())).toBeNull();
		expect(await validarAccess(conToken("no.es.jwt"), entorno())).toBeNull();
		expect(await validarAccess(conToken(await token({}, { alg: "HS256" })), entorno())).toBeNull();
	});

	it("rechaza firma de otra llave y llave desconocida", async () => {
		expect(await validarAccess(conToken(await token({}, { llave: "otra" })), entorno())).toBeNull();
		expect(await validarAccess(conToken(await token({}, { kid: "otra-llave" })), entorno())).toBeNull();
	});

	it("rechaza aud, iss, vencimiento o correo incorrectos", async () => {
		const ahora = Math.floor(Date.now() / 1000);
		for (const datos of [
			{ aud: ["otra-aplicacion"] },
			{ iss: "https://otro-equipo.cloudflareaccess.com" },
			{ exp: ahora - 1 },
			{ exp: undefined },
			{ nbf: ahora + 3600 },
			{ email: undefined },
		]) {
			expect(await validarAccess(conToken(await token(datos)), entorno()), JSON.stringify(datos)).toBeNull();
		}
	});

	it("rechaza el payload alterado después de firmar", async () => {
		const [c, , f] = (await token()).split(".");
		const falso = btoa(JSON.stringify({ iss: `https://${DOMINIO}`, aud: [AUD], email: "intruso@example.com", exp: 9999999999 }))
			.replace(/=+$/, "")
			.replace(/\+/g, "-")
			.replace(/\//g, "_");
		expect(await validarAccess(conToken(`${c}.${falso}.${f}`), entorno())).toBeNull();
	});

	it("falla cerrado si falta ACCESS_AUD o ACCESS_TEAM_DOMAIN", async () => {
		const t = await token();
		expect(await validarAccess(conToken(t), entorno({ ACCESS_AUD: undefined }))).toBeNull();
		expect(await validarAccess(conToken(t), entorno({ ACCESS_TEAM_DOMAIN: undefined }))).toBeNull();
	});

	it("ADMIN_DEV_EMAIL solo funciona en localhost", async () => {
		const dev = entorno({ ADMIN_DEV_EMAIL: "dev@localhost", ACCESS_AUD: undefined });
		expect(await validarAccess(new Request("http://127.0.0.1:8787/api/admin/yo"), dev)).toEqual({ email: "dev@localhost" });
		expect(await validarAccess(new Request(URL_ADMIN), dev)).toBeNull();
	});
});
