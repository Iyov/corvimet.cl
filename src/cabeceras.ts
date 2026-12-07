// Middleware común de cabeceras para las respuestas que genera el Worker.
// _headers solo se aplica a los archivos estáticos (Static Assets), no a lo que devuelve el código.
// Las respuestas de la API son JSON o redirecciones: no cargan recursos, por eso la CSP es mínima.

const SEGURIDAD: Record<string, string> = {
	"Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
	"Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"Permissions-Policy":
		"accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
	"Cross-Origin-Opener-Policy": "same-origin",
	"Cross-Origin-Resource-Policy": "same-origin",
	"X-Robots-Tag": "noindex",
	"Cache-Control": "no-store",
};

export function conCabeceras(respuesta: Response): Response {
	const r = new Response(respuesta.body, respuesta);
	for (const [nombre, valor] of Object.entries(SEGURIDAD)) {
		r.headers.set(nombre, valor);
	}
	return r;
}

export function json(datos: unknown, estado = 200, extra: Record<string, string> = {}): Response {
	return conCabeceras(
		new Response(JSON.stringify(datos), {
			status: estado,
			headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
		}),
	);
}
