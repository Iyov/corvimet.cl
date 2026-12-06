// Bindings, variables y secretos del Worker (ver wrangler.jsonc y docs/05-despliegue-y-entornos.md).

export interface Entorno {
	ASSETS: Fetcher;
	CONTACT_LIMITER?: RateLimit;
	/** Binding send_email de Email Service; se agrega al pasar a EMAIL_MODE "real". */
	EMAIL?: SendEmail;
	EMAIL_MODE: string;
	NOTIFY_EMAIL: string;
	CONTACT_FROM: string;
	/** Secreto (wrangler secret put). */
	TURNSTILE_SECRET?: string;
}
