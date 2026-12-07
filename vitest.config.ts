import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Pruebas dentro del runtime de Workers (Miniflare), con la configuración de wrangler.jsonc.
// TURNSTILE_SECRET usa la clave de prueba pública de Cloudflare que siempre valida.
export default defineConfig({
	plugins: [
		cloudflareTest({
			wrangler: { configPath: "./wrangler.jsonc" },
			miniflare: { bindings: { TURNSTILE_SECRET: "1x0000000000000000000000000000000AA" } },
		}),
	],
});
