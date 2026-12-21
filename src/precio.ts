// Precio vigente (RA-02, RT-04): la ÚNICA función de precio. La usan las páginas (HTMLRewriter),
// el mantenedor y, en la etapa 5, el carrito y el checkout. Las ofertas se guardan como instantes UTC
// y se editan en hora de Chile (America/Santiago, con horario de verano).

export const ZONA = "America/Santiago";

export interface PrecioBase {
	price_clp: number;
	sale_price_clp: number | null;
	sale_from: string | null; // ISO 8601 UTC; null = sin fecha de inicio
	sale_to: string | null; // ISO 8601 UTC; null = sin fecha de término
}

export interface PrecioVigente {
	precio: number; // lo que se cobra hoy
	normal: number;
	oferta: boolean;
	hasta: string | null; // término de la oferta vigente (UTC)
}

export function precioVigente(p: PrecioBase, ahora: Date = new Date()): PrecioVigente {
	const t = ahora.getTime();
	const activa =
		p.sale_price_clp !== null &&
		p.sale_price_clp < p.price_clp &&
		(p.sale_from === null || Date.parse(p.sale_from) <= t) &&
		(p.sale_to === null || t < Date.parse(p.sale_to));
	return activa
		? { precio: p.sale_price_clp as number, normal: p.price_clp, oferta: true, hasta: p.sale_to }
		: { precio: p.price_clp, normal: p.price_clp, oferta: false, hasta: null };
}

/** $1.011.500 (mismo formato que tools/diseno.py; Intl "es-CL" no agrupa los números de 4 cifras). */
export function formatoClp(n: number): string {
	return "$" + String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function partesChile(fecha: Date): Record<string, number> {
	const partes = new Intl.DateTimeFormat("en-US", {
		timeZone: ZONA,
		hourCycle: "h23",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	}).formatToParts(fecha);
	const r: Record<string, number> = {};
	for (const p of partes) if (p.type !== "literal") r[p.type] = Number(p.value);
	return r;
}

/** Diferencia en minutos entre la hora de Chile y UTC en ese instante (-180 en verano, -240 en invierno). */
function desfaseChile(fecha: Date): number {
	const p = partesChile(fecha);
	const comoUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
	return Math.round((comoUtc - Math.floor(fecha.getTime() / 1000) * 1000) / 60000);
}

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "2026-12-24T09:00" en hora de Chile → "2026-12-24T12:00:00.000Z". null si el texto no es válido. */
export function chileAUtc(local: string): string | null {
	const m = LOCAL.exec(local);
	if (!m) return null;
	const [, a, mes, d, h, min] = m.map(Number);
	const supuesto = Date.UTC(a, mes - 1, d, h, min);
	const comprobar = new Date(supuesto);
	if (comprobar.getUTCMonth() !== mes - 1 || comprobar.getUTCDate() !== d || h > 23 || min > 59) return null;
	let t = supuesto - desfaseChile(new Date(supuesto)) * 60000;
	const segundo = supuesto - desfaseChile(new Date(t)) * 60000;
	if (segundo !== t) t = segundo; // cerca del cambio de horario
	return new Date(t).toISOString();
}

/** "2026-12-24T12:00:00.000Z" → "2026-12-24T09:00" (hora de Chile, para <input type="datetime-local">). */
export function utcAChile(iso: string): string {
	const p = partesChile(new Date(iso));
	const dos = (n: number) => String(n).padStart(2, "0");
	return `${p.year}-${dos(p.month)}-${dos(p.day)}T${dos(p.hour)}:${dos(p.minute)}`;
}

/** Último día de una oferta en hora de Chile: una oferta "hasta" el 01-01 a las 00:00 termina el 31-12. */
export function ultimoDiaChile(hasta: string): { texto: string; iso: string } {
	const p = partesChile(new Date(Date.parse(hasta) - 1));
	const dos = (n: number) => String(n).padStart(2, "0");
	return { texto: `${dos(p.day)}-${dos(p.month)}-${p.year}`, iso: `${p.year}-${dos(p.month)}-${dos(p.day)}` };
}
