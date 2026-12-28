// Worker de corvimet.cl. Los archivos de public/ se sirven directo (Static Assets); el Worker se ejecuta
// primero para /api/* y para las páginas con precios (assets.run_worker_first en wrangler.jsonc).

import { manejarAdmin } from "./admin";
import { json } from "./cabeceras";
import { manejarContacto } from "./contacto";
import type { Entorno } from "./entorno";
import { servirMedia } from "./fotos";
import { manejarRetorno, manejarTienda } from "./tienda";
import { conDatosVivos, esPaginaConDatos } from "./vivo";

export default {
	async fetch(request: Request, env: Entorno): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === "/api/contact") {
			return manejarContacto(request, env);
		}
		if (pathname.startsWith("/api/admin/")) {
			return manejarAdmin(request, env);
		}
		if (pathname === "/pedido/resultado" || pathname === "/pedido/resultado/") {
			return manejarRetorno(request, env);
		}
		const tienda = await manejarTienda(request, env, pathname);
		if (tienda) return tienda;
		if (pathname.startsWith("/media/")) {
			return servirMedia(request, env);
		}
		if (pathname.startsWith("/api/")) {
			return json({ ok: false, error: "no_encontrado" }, 404);
		}
		if ((request.method === "GET" || request.method === "HEAD") && esPaginaConDatos(pathname)) {
			return conDatosVivos(request, env);
		}
		return env.ASSETS.fetch(request);
	},
} satisfies ExportedHandler<Entorno>;
