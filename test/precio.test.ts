import { describe, expect, it } from "vitest";
import { chileAUtc, formatoClp, precioVigente, ultimoDiaChile, utcAChile } from "../src/precio";

const base = { price_clp: 595000, sale_price_clp: 499000, sale_from: "2026-12-01T03:00:00.000Z", sale_to: "2027-01-01T03:00:00.000Z" };

describe("precio vigente", () => {
	it("sin oferta: precio normal", () => {
		const v = precioVigente({ ...base, sale_price_clp: null, sale_from: null, sale_to: null });
		expect(v).toEqual({ precio: 595000, normal: 595000, oferta: false, hasta: null });
	});

	it("dentro de la ventana: precio de oferta", () => {
		expect(precioVigente(base, new Date("2026-12-15T12:00:00Z"))).toMatchObject({ precio: 499000, oferta: true });
	});

	it("bordes: empieza justo en sale_from y termina justo antes de sale_to", () => {
		expect(precioVigente(base, new Date("2026-12-01T02:59:59.999Z")).oferta).toBe(false);
		expect(precioVigente(base, new Date("2026-12-01T03:00:00.000Z")).oferta).toBe(true);
		expect(precioVigente(base, new Date("2027-01-01T02:59:59.999Z")).oferta).toBe(true);
		expect(precioVigente(base, new Date("2027-01-01T03:00:00.000Z")).oferta).toBe(false);
	});

	it("sin inicio o sin término: abierta por ese lado", () => {
		expect(precioVigente({ ...base, sale_from: null }, new Date("2020-01-01Z")).oferta).toBe(true);
		expect(precioVigente({ ...base, sale_to: null }, new Date("2030-01-01Z")).oferta).toBe(true);
	});

	it("una oferta igual o mayor que el precio normal no se aplica", () => {
		expect(precioVigente({ ...base, sale_price_clp: 595000 }, new Date("2026-12-15Z")).oferta).toBe(false);
		expect(precioVigente({ ...base, sale_price_clp: 700000 }, new Date("2026-12-15Z")).precio).toBe(595000);
	});
});

describe("hora de Chile", () => {
	it("verano (UTC-3) e invierno (UTC-4)", () => {
		expect(chileAUtc("2026-01-15T10:00")).toBe("2026-01-15T13:00:00.000Z");
		expect(chileAUtc("2026-07-15T10:00")).toBe("2026-07-15T14:00:00.000Z");
	});

	it("alrededor del cambio de horario de abril y septiembre de 2026", () => {
		// 5 de abril: a las 00:00 (UTC-3) vuelve a 23:00 del 4 (UTC-4)
		expect(chileAUtc("2026-04-03T12:00")).toBe("2026-04-03T15:00:00.000Z");
		expect(chileAUtc("2026-04-06T12:00")).toBe("2026-04-06T16:00:00.000Z");
		// 6 de septiembre: a las 00:00 (UTC-4) salta a 01:00 (UTC-3)
		expect(chileAUtc("2026-09-05T12:00")).toBe("2026-09-05T16:00:00.000Z");
		expect(chileAUtc("2026-09-07T12:00")).toBe("2026-09-07T15:00:00.000Z");
	});

	it("ida y vuelta", () => {
		for (const t of ["2026-01-15T10:00", "2026-07-15T23:59", "2026-12-24T00:00"]) {
			expect(utcAChile(chileAUtc(t) as string)).toBe(t);
		}
	});

	it("rechaza fechas inválidas", () => {
		for (const t of ["", "2026-02-30T10:00", "2026-13-01T10:00", "2026-01-01T24:00", "2026-01-01 10:00", "mañana"]) {
			expect(chileAUtc(t)).toBeNull();
		}
	});

	it("último día de una oferta que termina a medianoche", () => {
		expect(ultimoDiaChile("2027-01-01T03:00:00.000Z")).toEqual({ texto: "31-12-2026", iso: "2026-12-31" });
		expect(ultimoDiaChile("2026-12-24T15:00:00.000Z")).toEqual({ texto: "24-12-2026", iso: "2026-12-24" });
	});
});

describe("formato CLP", () => {
	it("igual que tools/diseno.py, también con 4 cifras", () => {
		expect(formatoClp(1011500)).toBe("$1.011.500");
		expect(formatoClp(1000)).toBe("$1.000");
		expect(formatoClp(999)).toBe("$999");
	});
});
