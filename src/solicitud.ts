// Lectura y controles comunes de las peticiones públicas (contacto y tienda).

/** Lee el cuerpo por partes y se detiene apenas supera el máximo (no depende de Content-Length). */
export async function leerConLimite(request: Request, maximo: number): Promise<Uint8Array | null> {
	if (!request.body) return new Uint8Array();
	const lector = request.body.getReader();
	const partes: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await lector.read();
		if (done) break;
		total += value.byteLength;
		if (total > maximo) {
			await lector.cancel();
			return null;
		}
		partes.push(value);
	}
	const cuerpo = new Uint8Array(total);
	let pos = 0;
	for (const p of partes) {
		cuerpo.set(p, pos);
		pos += p.byteLength;
	}
	return cuerpo;
}

export function mismoOrigen(request: Request): boolean {
	const origen = request.headers.get("Origin");
	return origen !== null && origen === new URL(request.url).origin;
}

export function tipoContenido(request: Request): string {
	return (request.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
}

/** true si se puede seguir. Sin binding (pruebas o local) no limita. */
export async function dentroDelLimite(limitador: RateLimit | undefined, clave: string): Promise<boolean> {
	return limitador ? (await limitador.limit({ key: clave })).success : true;
}
