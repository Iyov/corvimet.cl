// Worker de corvimet.cl. Los archivos de public/ se sirven directo (Static Assets);
// el Worker solo se ejecuta para /api/* (assets.run_worker_first en wrangler.jsonc).

import { json } from "./cabeceras";
import { manejarContacto } from "./contacto";
import type { Entorno } from "./entorno";

export default {
	async fetch(request: Request, env: Entorno): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === "/api/contact") {
			return manejarContacto(request, env);
		}
		if (pathname.startsWith("/api/")) {
			return json({ ok: false, error: "no_encontrado" }, 404);
		}
		return env.ASSETS.fetch(request);
	},
} satisfies ExportedHandler<Entorno>;
