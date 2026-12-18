const MAX_BODY_BYTES = 64 * 1024;
const GAS_TIMEOUT_MS = 25_000;
const DEDUP_TTL_SECONDS = 120;

const REPLY_KEYBOARD_BUTTONS = new Set([
	"💰 Saldo Kas",
	"📋 Riwayat Kas",
	"📈 Pemasukan",
	"📉 Pengeluaran",
	"📊 Rekap Kas",
	"⚠️ Tunggakan M1–M4",
	"⚠️ Tunggakan",
	"📑 Laporan Kas",
	"🔍 Cek Siswa",
	"➕ Input Admin",
	"💵 Catat Bayar Siswa",
	"📈 Catat Pemasukan",
	"📉 Catat Pengeluaran",
	"🗑️ Hapus Data",
	"❌ Batal Input",
	"ℹ️ Bantuan",
	"❌ Tutup Menu",
]);

interface TelegramChat {
	id: number | string;
	type?: string;
}

interface TelegramUser {
	is_bot?: boolean;
	username?: string;
}

interface TelegramMessage {
	chat?: TelegramChat;
	from?: TelegramUser;
	text?: string;
}

interface TelegramCallbackQuery {
	id?: string;
	from?: TelegramUser;
	message?: TelegramMessage;
	data?: string;
}

interface TelegramUpdate {
	update_id?: number;
	message?: TelegramMessage;
	edited_message?: TelegramMessage;
	channel_post?: TelegramMessage;
	callback_query?: TelegramCallbackQuery;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store",
		},
	});
}

async function timingSafeEquals(actual: string, expected: string): Promise<boolean> {
	if (!actual || !expected) return false;
	const encoder = new TextEncoder();
	const [actualHash, expectedHash] = await Promise.all([
		crypto.subtle.digest("SHA-256", encoder.encode(actual)),
		crypto.subtle.digest("SHA-256", encoder.encode(expected)),
	]);
	return crypto.subtle.timingSafeEqual(actualHash, expectedHash);
}

export function inspectTelegramUpdate(update: TelegramUpdate): {
	shouldForward: boolean;
	reason: string;
	command?: string;
	chatType?: string;
} {
	if (update.callback_query) {
		const cb = update.callback_query;
		if (cb.from?.is_bot) {
			return { shouldForward: false, reason: "bot_callback" };
		}
		const data = typeof cb.data === "string" ? cb.data.trim() : "";
		if (!data) {
			return { shouldForward: false, reason: "empty_callback" };
		}
		const command = data.split(/\s+/, 1)[0]?.toLowerCase() ?? "";
		return {
			shouldForward: true,
			reason: "callback_query",
			command,
			chatType: cb.message?.chat?.type ?? "unknown",
		};
	}

	const msg = update.message ?? update.edited_message ?? update.channel_post;
	if (!msg || !msg.chat || msg.chat.id === undefined || msg.chat.id === null) {
		return { shouldForward: false, reason: "no_message" };
	}

	const isAnonAdmin = msg.from?.username === "GroupAnonymousBot";
	if (msg.from?.is_bot && !isAnonAdmin) {
		return { shouldForward: false, reason: "bot_message", chatType: msg.chat.type };
	}

	const text = typeof msg.text === "string" ? msg.text.trim() : "";
	if (!text) {
		return { shouldForward: false, reason: "no_text", chatType: msg.chat.type };
	}

	const chatType = msg.chat.type ?? "unknown";
	const isGroup = chatType !== "private";
	const isKeyboardButton = REPLY_KEYBOARD_BUTTONS.has(text);
	if (isGroup && !text.startsWith("/") && !isKeyboardButton) {
		return { shouldForward: false, reason: "group_non_command", chatType };
	}

	const firstToken = text.split(/\s+/, 1)[0] ?? "";
	const command = isKeyboardButton ? text : firstToken.toLowerCase().split("@", 1)[0];
	return { shouldForward: true, reason: isKeyboardButton ? "reply_keyboard" : "valid_command", command, chatType };
}

async function isDuplicateUpdate(updateId: number): Promise<boolean> {
	try {
		const cache = caches.default;
		const key = new Request(`https://dedup.kas-telegram-bridge.internal/update/${updateId}`);
		const existing = await cache.match(key);
		if (existing) return true;
		await cache.put(
			key,
			new Response("1", {
				headers: { "cache-control": `public, max-age=${DEDUP_TTL_SECONDS}` },
			}),
		);
		return false;
	} catch {
		return false;
	}
}

async function forwardToGas(
	gasWebhookUrl: string,
	rawBody: string,
	meta: { updateId?: number; command?: string; chatType?: string },
): Promise<void> {
	const startedAt = Date.now();
	try {
		const response = await fetch(gasWebhookUrl, {
			method: "POST",
			redirect: "follow",
			headers: { "content-type": "application/json; charset=utf-8" },
			body: rawBody,
			signal: AbortSignal.timeout(GAS_TIMEOUT_MS),
		});
		// Drain response body so the subrequest finishes cleanly inside waitUntil
		await response.text();
		console.log(
			JSON.stringify({
				event: "telegram_forward_done",
				updateId: meta.updateId ?? null,
				command: meta.command ?? null,
				chatType: meta.chatType ?? null,
				gasStatus: response.status,
				latencyMs: Date.now() - startedAt,
			}),
		);
	} catch (error) {
		console.error(
			JSON.stringify({
				event: "telegram_forward_error",
				updateId: meta.updateId ?? null,
				command: meta.command ?? null,
				chatType: meta.chatType ?? null,
				latencyMs: Date.now() - startedAt,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
	}
}

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url);

		if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
			return jsonResponse({
				ok: true,
				service: "kas-telegram-bridge",
				mode: "stateless-webhook-relay",
			});
		}

		if (request.method !== "POST") {
			return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
		}

		if (url.pathname !== "/" && url.pathname !== "/webhook") {
			return jsonResponse({ ok: false, error: "Not found" }, 404);
		}

		const expectedSecret = env.TG_WEBHOOK_SECRET ?? "";
		const gasWebhookUrl = env.GAS_WEBHOOK_URL ?? "";
		if (!expectedSecret || !gasWebhookUrl) {
			console.error(
				JSON.stringify({
					event: "misconfigured_secrets",
					hasSecret: Boolean(expectedSecret),
					hasGasUrl: Boolean(gasWebhookUrl),
				}),
			);
			return jsonResponse({ ok: false, error: "Bridge not configured" }, 500);
		}

		const providedSecret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
		const validSecret = await timingSafeEquals(providedSecret, expectedSecret);
		if (!validSecret) {
			console.warn(JSON.stringify({ event: "telegram_webhook_unauthorized" }));
			return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
		}

		const contentLength = Number(request.headers.get("content-length") ?? "0");
		if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
			return jsonResponse({ ok: false, error: "Payload too large" }, 413);
		}

		const rawBody = await request.text();
		if (rawBody.length > MAX_BODY_BYTES) {
			return jsonResponse({ ok: false, error: "Payload too large" }, 413);
		}

		let update: TelegramUpdate;
		try {
			update = JSON.parse(rawBody) as TelegramUpdate;
		} catch {
			return jsonResponse({ ok: false, error: "Invalid JSON" }, 400);
		}

		const inspection = inspectTelegramUpdate(update);
		if (!inspection.shouldForward) {
			console.log(
				JSON.stringify({
					event: "telegram_webhook_ignored",
					updateId: update.update_id ?? null,
					reason: inspection.reason,
					chatType: inspection.chatType ?? null,
				}),
			);
			return jsonResponse({ ok: true, forwarded: false, reason: inspection.reason });
		}

		if (typeof update.update_id === "number") {
			const duplicate = await isDuplicateUpdate(update.update_id);
			if (duplicate) {
				console.log(
					JSON.stringify({
						event: "telegram_webhook_deduped",
						updateId: update.update_id,
					}),
				);
				return jsonResponse({ ok: true, forwarded: false, reason: "duplicate" });
			}
		}

		// Return HTTP 200 to Telegram immediately (<5ms) and forward to GAS in the background
		ctx.waitUntil(
			forwardToGas(gasWebhookUrl, rawBody, {
				updateId: update.update_id,
				command: inspection.command,
				chatType: inspection.chatType,
			}),
		);

		return jsonResponse({ ok: true, forwarded: true });
	},
} satisfies ExportedHandler<Env>;
