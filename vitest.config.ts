import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Pruebas dentro del runtime de Workers (Miniflare), con la configuración de wrangler.jsonc.
// TURNSTILE_SECRET usa la clave de prueba pública de Cloudflare que siempre valida.
// D1: test/aplicar-migraciones.ts aplica migrations/ (esquema + carga inicial) antes de cada archivo.
export default defineConfig(async () => {
	const migraciones = await readD1Migrations("./migrations");
	return {
		plugins: [
			cloudflareTest({
				wrangler: { configPath: "./wrangler.jsonc" },
				miniflare: {
					bindings: {
						TURNSTILE_SECRET: "1x0000000000000000000000000000000AA",
						ACCESS_AUD: "aud-de-prueba",
						ADMIN_DEV_EMAIL: "", // anula el de .dev.vars: las pruebas usan JWT reales
						FLOW_API_KEY: "", // igual que arriba: cada prueba pone sus claves falsas
						FLOW_SECRET_KEY: "",
						TEST_MIGRATIONS: migraciones,
					},
				},
			}),
		],
		test: { setupFiles: ["./test/aplicar-migraciones.ts"] },
	};
});
