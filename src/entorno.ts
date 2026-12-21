// Bindings, variables y secretos del Worker (ver wrangler.jsonc y docs/05-despliegue-y-entornos.md).

export interface Entorno {
	ASSETS: Fetcher;
	/** D1: catálogo, auditoría y configuración (migrations/). */
	DB: D1Database;
	/** R2: fotos subidas desde el mantenedor, servidas en /media/*. */
	MEDIA: R2Bucket;
	CONTACT_LIMITER?: RateLimit;
	/** Binding send_email de Email Service; se agrega al pasar a EMAIL_MODE "real". */
	EMAIL?: SendEmail;
	EMAIL_MODE: string;
	NOTIFY_EMAIL: string;
	CONTACT_FROM: string;
	/** Secreto (wrangler secret put). */
	TURNSTILE_SECRET?: string;
	/** Cloudflare Access del mantenedor: dominio del equipo (xxx.cloudflareaccess.com) y AUD de la aplicación. */
	ACCESS_TEAM_DOMAIN?: string;
	ACCESS_AUD?: string;
	/** Solo en .dev.vars: entra al mantenedor sin Access, y únicamente en localhost. */
	ADMIN_DEV_EMAIL?: string;
}
