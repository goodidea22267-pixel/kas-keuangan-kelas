import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "kas-telegram-bridge",
		compatibilityDate: "2026-12-18",
		entrypoint,
		observability: {
			enabled: true,
			redactQueryString: true,
			logs: {
				enabled: true,
				headSamplingRate: 1,
				invocationLogs: true,
			},
			traces: {
				enabled: true,
				headSamplingRate: 0.1,
			},
		},
		env: {
			TG_WEBHOOK_SECRET: bindings.secret(),
			GAS_WEBHOOK_URL: bindings.secret(),
		},
	},
});
