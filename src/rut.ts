// RUT chileno: normalización y dígito verificador (módulo 11), RT-06.

export function digitoVerificador(numero: string): string {
	let suma = 0;
	let factor = 2;
	for (let i = numero.length - 1; i >= 0; i--) {
		suma += Number(numero[i]) * factor;
		factor = factor === 7 ? 2 : factor + 1;
	}
	const resto = 11 - (suma % 11);
	return resto === 11 ? "0" : resto === 10 ? "K" : String(resto);
}

/** "12.345.678-5", "12345678-5" o "123456785" → "12345678-5". null si no es un RUT válido. */
export function normalizarRut(texto: string): string | null {
	const m = /^0*([1-9]\d{5,7})([\dK])$/.exec(texto.toUpperCase().replace(/[.\s-]/g, ""));
	return m && digitoVerificador(m[1]) === m[2] ? `${m[1]}-${m[2]}` : null;
}
