import type { Entorno } from "../src/entorno";

declare global {
	namespace Cloudflare {
		interface Env extends Entorno {}
	}
}
