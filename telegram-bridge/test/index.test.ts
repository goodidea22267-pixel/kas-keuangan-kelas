import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import worker, { inspectTelegramUpdate } from "../src/index.ts";

const TEST_SECRET = "rahasia-uji-webhook-kas-2026";
const TEST_GAS_URL = "https://script.google.com/macros/s/TEST_DEPLOY_ID/exec?tg=rahasia-uji";

function createTestEnv(): Env {
	return {
		TG_WEBHOOK_SECRET: TEST_SECRET,
		GAS_WEBHOOK_URL: TEST_GAS_URL,
	};
}

function createTestCtx() {
	const pending: Promise<unknown>[] = [];
	const ctx = {
		waitUntil(promise: Promise<unknown>) {
			pending.push(promise);
		},
		passThroughOnException() {},
	} as unknown as ExecutionContext;
	return { ctx, flush: () => Promise.all(pending) };
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("kas-telegram-bridge", () => {
	it("menjawab 200 OK pada endpoint /health", async () => {
		const res = await exports.default.fetch("https://example.com/health");
		expect(res.status).toBe(200);
		const body = (await res.json()) as { ok: boolean; service: string };
		expect(body.ok).toBe(true);
		expect(body.service).toBe("kas-telegram-bridge");
	});

	it("menolak request POST tanpa secret token yang cocok (401)", async () => {
		const { ctx } = createTestCtx();
		const req = new Request("https://example.com/", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-telegram-bot-api-secret-token": "salah",
			},
			body: JSON.stringify({ update_id: 101 }),
		});
		const res = await worker.fetch(req, createTestEnv(), ctx);
		expect(res.status).toBe(401);
	});

	it("menyaring pesan obrolan biasa di grup tanpa memanggil GAS", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch");
		const { ctx, flush } = createTestCtx();
		const req = new Request("https://example.com/", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-telegram-bot-api-secret-token": TEST_SECRET,
			},
			body: JSON.stringify({
				update_id: 201,
				message: {
					chat: { id: -1005624099404, type: "supergroup" },
					from: { is_bot: false, username: "siswa1" },
					text: "Halo teman-teman, besok bayar kas ya",
				},
			}),
		});
		const res = await worker.fetch(req, createTestEnv(), ctx);
		await flush();
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true, forwarded: false, reason: "group_non_command" });
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("meneruskan perintah /saldo dari grup dan admin anonim ke GAS via waitUntil", async () => {
		const fetchSpy = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(new Response("OK", { status: 200 }));
		const { ctx, flush } = createTestCtx();
		const payload = {
			update_id: 301,
			message: {
				chat: { id: -1005624099404, type: "supergroup" },
				from: { is_bot: true, username: "GroupAnonymousBot" },
				text: "/saldo@Kaskelas10_bot",
			},
		};
		const req = new Request("https://example.com/", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-telegram-bot-api-secret-token": TEST_SECRET,
			},
			body: JSON.stringify(payload),
		});

		const res = await worker.fetch(req, createTestEnv(), ctx);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ ok: true, forwarded: true });

		await flush();
		expect(fetchSpy).toHaveBeenCalledTimes(1);
		const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
		expect(calledUrl).toBe(TEST_GAS_URL);
		expect(calledInit?.method).toBe("POST");
		expect(calledInit?.redirect).toBe("follow");
		expect(calledInit?.body).toBe(JSON.stringify(payload));
	});

	it("mencegah pemrosesan ganda untuk update_id yang sama", async () => {
		const fetchSpy = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(new Response("OK", { status: 200 }));
		const payload = JSON.stringify({
			update_id: 401,
			message: {
				chat: { id: 123456, type: "private" },
				from: { is_bot: false },
				text: "/riwayat",
			},
		});
		const headers = {
			"content-type": "application/json",
			"x-telegram-bot-api-secret-token": TEST_SECRET,
		};

		const first = createTestCtx();
		const res1 = await worker.fetch(
			new Request("https://example.com/webhook", { method: "POST", headers, body: payload }),
			createTestEnv(),
			first.ctx,
		);
		await first.flush();
		expect(res1.status).toBe(200);
		expect(await res1.json()).toEqual({ ok: true, forwarded: true });

		const second = createTestCtx();
		const res2 = await worker.fetch(
			new Request("https://example.com/webhook", { method: "POST", headers, body: payload }),
			createTestEnv(),
			second.ctx,
		);
		await second.flush();
		expect(res2.status).toBe(200);
		expect(await res2.json()).toEqual({ ok: true, forwarded: false, reason: "duplicate" });
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it("mengabaikan pesan bot lain yang bukan GroupAnonymousBot", () => {
		const result = inspectTelegramUpdate({
			update_id: 501,
			message: {
				chat: { id: -1005624099404, type: "supergroup" },
				from: { is_bot: true, username: "OtherBot" },
				text: "/saldo",
			},
		});
		expect(result.shouldForward).toBe(false);
		expect(result.reason).toBe("bot_message");
	});

	it("meneruskan klik tombol inline callback_query ke GAS", () => {
		const result = inspectTelegramUpdate({
			update_id: 601,
			callback_query: {
				id: "cb-1",
				from: { is_bot: false, username: "siswa1" },
				message: { chat: { id: -1005624099404, type: "supergroup" } },
				data: "/belumlunas",
			},
		});
		expect(result.shouldForward).toBe(true);
		expect(result.reason).toBe("callback_query");
		expect(result.command).toBe("/belumlunas");
	});

	it("meneruskan tombol Reply Keyboard di grup ke GAS", () => {
		const result = inspectTelegramUpdate({
			update_id: 602,
			message: {
				chat: { id: -1005624099404, type: "supergroup" },
				from: { is_bot: false, username: "siswa1" },
				text: "⚠️ Tunggakan M1–M4",
			},
		});
		expect(result.shouldForward).toBe(true);
		expect(result.reason).toBe("reply_keyboard");
	});

	it("meneruskan tombol Reply Keyboard baru (Laporan, Pemasukan, Input Admin) ke GAS", () => {
		for (const label of ["⚠️ Tunggakan", "📈 Pemasukan", "📉 Pengeluaran", "📑 Laporan Kas", "➕ Input Admin", "🗑️ Hapus Data"]) {
			const result = inspectTelegramUpdate({
				update_id: 603,
				message: {
					chat: { id: -1005624099404, type: "supergroup" },
					from: { is_bot: false, username: "admin1" },
					text: label,
				},
			});
			expect(result.shouldForward).toBe(true);
			expect(result.reason).toBe("reply_keyboard");
		}
	});
});
