/**
 * Microsoft Entra token acquisition for the Loki Copilot CLI Extension.
 *
 * Authentication order: Windows WAM Broker -> Browser Loopback PKCE -> Device Code Flow.
 * All child processes run with `windowsHide: true` so no console window pops up.
 */

import { execFile, spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
	AUTHORITY,
	CLIENT_ID,
	LOKI_RESOURCE,
	getWamCachePath,
	loadExtensionConfig,
	saveExtensionConfig,
} from "./config.mjs";

const execFileAsync = promisify(execFile);
const HELPER = join(dirname(fileURLToPath(import.meta.url)), "wam-helper.mjs");
const EVENT_PREFIX = "__LOKI_AUTH_EVENT__";
const REFRESH_SKEW_SEC = 5 * 60;

function resolveNodeExecutable() {
	if (/\bnode(\.exe)?$/i.test(process.execPath)) {
		return process.execPath;
	}
	return process.platform === "win32" ? "node.exe" : "node";
}

function runHelper(args, timeoutMs, preferredMethod, options = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(resolveNodeExecutable(), [HELPER, ...args], {
			windowsHide: true,
			stdio: ["ignore", "pipe", "pipe"],
			env: {
				...process.env,
				LOKI_CLIENT_ID: CLIENT_ID,
				LOKI_RESOURCE: LOKI_RESOURCE,
				LOKI_AUTHORITY: AUTHORITY,
				LOKI_MSAL_CACHE_PATH: getWamCachePath(),
				...(preferredMethod ? { LOKI_PREFERRED_METHOD: preferredMethod } : {}),
			},
		});

		let stdout = "";
		let stderr = "";
		let stderrBuf = "";
		let settled = false;

		const done = (err, value) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			options.signal?.removeEventListener("abort", onAbort);
			if (err) reject(err);
			else resolve(value);
		};

		const onAbort = () => {
			child.kill();
			done(new Error("Authentication aborted."));
		};
		if (options.signal?.aborted) {
			child.kill();
			done(new Error("Authentication aborted."));
			return;
		}
		options.signal?.addEventListener("abort", onAbort, { once: true });

		const timer = setTimeout(() => {
			child.kill();
			done(new Error("Authentication timed out."));
		}, timeoutMs);
		timer.unref?.();

		child.stdout.on("data", (chunk) => {
			stdout += chunk.toString("utf8");
		});
		child.stderr.on("data", (chunk) => {
			stderrBuf += chunk.toString("utf8");
			const lines = stderrBuf.split(/\r?\n/);
			stderrBuf = lines.pop() ?? "";
			for (const line of lines) {
				if (line.startsWith(EVENT_PREFIX)) {
					try {
						options.onPrompt?.(JSON.parse(line.slice(EVENT_PREFIX.length)));
					} catch {}
				} else if (line) {
					stderr += `${line}\n`;
				}
			}
		});
		child.on("error", (err) => done(err));
		child.on("close", () => {
			if (stderrBuf.startsWith(EVENT_PREFIX)) {
				try {
					options.onPrompt?.(JSON.parse(stderrBuf.slice(EVENT_PREFIX.length)));
				} catch {}
			} else if (stderrBuf) {
				stderr += stderrBuf;
			}
			const lastLine = stdout.trim().split(/\r?\n/).pop()?.trim();
			if (!lastLine) {
				done(new Error(`Empty output from the auth helper. ${stderr}`.trim()));
				return;
			}
			try {
				done(null, JSON.parse(lastLine));
			} catch {
				done(new Error(`Invalid JSON output from the auth helper. ${stderr}`.trim()));
			}
		});
	});
}

let inMemoryToken = null;

export async function detectWindowsUpn(signal) {
	if (process.platform !== "win32") return undefined;
	try {
		const { stdout } = await execFileAsync("whoami.exe", ["/upn"], {
			windowsHide: true,
			timeout: 5_000,
			signal,
		});
		const upn = stdout.trim();
		return upn.includes("@") ? upn : undefined;
	} catch {
		return undefined;
	}
}

export async function acquireWamToken(mode, loginHint, signalOrOptions) {
	const options =
		signalOrOptions && typeof signalOrOptions === "object" && "aborted" in signalOrOptions
			? { signal: signalOrOptions }
			: signalOrOptions || {};

	const nowSec = Math.floor(Date.now() / 1000);
	if (
		mode === "silent" &&
		inMemoryToken &&
		nowSec + REFRESH_SKEW_SEC < inMemoryToken.expiresAt &&
		(!loginHint || inMemoryToken.account.toLowerCase() === loginHint.toLowerCase())
	) {
		return inMemoryToken;
	}

	const cfg = loadExtensionConfig();
	const effectiveHint =
		mode === "interactive_only" || mode === "device_code"
			? undefined
			: loginHint || cfg.account || (await detectWindowsUpn(options.signal));

	if (
		mode === "silent" &&
		cfg.accessToken &&
		cfg.expiresAt &&
		nowSec + REFRESH_SKEW_SEC < cfg.expiresAt &&
		(!effectiveHint || (cfg.account && cfg.account.toLowerCase() === effectiveHint.toLowerCase()))
	) {
		inMemoryToken = {
			accessToken: cfg.accessToken,
			expiresAt: cfg.expiresAt,
			account: cfg.account || effectiveHint || "m365-user",
			authMethod: cfg.authMethod,
		};
		return inMemoryToken;
	}

	const timeoutMs = mode === "silent" ? 25_000 : mode === "device_code" ? 300_000 : 180_000;
	const parsed = await runHelper([mode, effectiveHint || ""], timeoutMs, cfg.authMethod, options);
	const accessToken = parsed.access_token;
	const expiresAt = parsed.exp;
	if (typeof parsed.error === "string" || typeof accessToken !== "string" || typeof expiresAt !== "number") {
		throw new Error(typeof parsed.error === "string" ? parsed.error : "Invalid response from the auth helper");
	}

	const account = typeof parsed.account === "string" ? parsed.account : effectiveHint || "m365-user";
	const authMethod =
		parsed.auth_method === "wam" || parsed.auth_method === "browser" || parsed.auth_method === "device_code"
			? parsed.auth_method
			: cfg.authMethod;
	inMemoryToken = { accessToken, expiresAt, account, authMethod };
	saveExtensionConfig({ account, authMethod, accessToken, expiresAt });
	return inMemoryToken;
}

export async function getValidToken(signal) {
	return acquireWamToken("silent", undefined, signal);
}
