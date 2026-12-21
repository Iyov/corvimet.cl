import type { D1Migration } from "@cloudflare/vitest-plugin";
import type { Entorno } from "../src/entorno";

declare global {
	namespace Cloudflare {
		interface Env extends Entorno {
			TEST_MIGRATIONS: D1Migration[];
		}
	}
}
