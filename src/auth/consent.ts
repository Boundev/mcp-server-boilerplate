// Renders the consent dialog the first time a client tries to authenticate,
// and remembers approvals via a signed cookie so users don't see it again.

import type { AuthRequest, ClientInfo } from "@cloudflare/workers-oauth-provider";

const COOKIE_NAME = "boundev-mcp-clients";
const ONE_YEAR = 60 * 60 * 24 * 365;

// ---------- crypto helpers --------------------------------------------------

async function importHmacKey(secret: string): Promise<CryptoKey> {
	if (!secret) throw new Error("COOKIE_ENCRYPTION_KEY is required for signing cookies");
	return crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);
}

const toHex = (buf: ArrayBuffer) =>
	Array.from(new Uint8Array(buf))
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");

const fromHex = (hex: string) =>
	new Uint8Array(hex.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)));

async function sign(key: CryptoKey, data: string): Promise<string> {
	const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
	return toHex(sig);
}

async function verify(key: CryptoKey, hex: string, data: string): Promise<boolean> {
	try {
		return await crypto.subtle.verify(
			"HMAC",
			key,
			fromHex(hex).buffer,
			new TextEncoder().encode(data),
		);
	} catch (e) {
		console.error("signature verify failed:", e);
		return false;
	}
}

// ---------- cookie read/write -----------------------------------------------

async function readApprovedClients(
	cookieHeader: string | null,
	secret: string,
): Promise<string[] | null> {
	if (!cookieHeader) return null;

	const target = cookieHeader
		.split(";")
		.map((c) => c.trim())
		.find((c) => c.startsWith(`${COOKIE_NAME}=`));
	if (!target) return null;

	const [sig, base64Payload] = target.slice(COOKIE_NAME.length + 1).split(".");
	if (!sig || !base64Payload) return null;

	const payload = atob(base64Payload);
	const key = await importHmacKey(secret);
	if (!(await verify(key, sig, payload))) return null;

	try {
		const list = JSON.parse(payload);
		if (Array.isArray(list) && list.every((x) => typeof x === "string")) {
			return list as string[];
		}
	} catch (e) {
		console.error("approved-clients cookie wasn't valid JSON:", e);
	}
	return null;
}

/** Did the user previously approve this client? */
export async function isClientApproved(
	request: Request,
	clientId: string,
	secret: string,
): Promise<boolean> {
	if (!clientId) return false;
	const list = await readApprovedClients(request.headers.get("Cookie"), secret);
	return !!list?.includes(clientId);
}

// ---------- consent form parsing --------------------------------------------

export type ParsedApproval = {
	state: any;
	headers: Record<string, string>;
};

/** Parse the POST from the consent form and produce a Set-Cookie header. */
export async function parseConsentForm(
	request: Request,
	secret: string,
): Promise<ParsedApproval> {
	if (request.method !== "POST") {
		throw new Error("expected POST for consent form");
	}

	const form = await request.formData();
	const encoded = form.get("state");
	if (typeof encoded !== "string" || !encoded) {
		throw new Error("missing state in form data");
	}

	const state = JSON.parse(atob(encoded)) as { oauthReqInfo?: AuthRequest };
	const clientId = state.oauthReqInfo?.clientId;
	if (!clientId) throw new Error("could not find clientId in state");

	const existing =
		(await readApprovedClients(request.headers.get("Cookie"), secret)) || [];
	const updated = Array.from(new Set([...existing, clientId]));

	const payload = JSON.stringify(updated);
	const key = await importHmacKey(secret);
	const sig = await sign(key, payload);

	const cookie =
		`${COOKIE_NAME}=${sig}.${btoa(payload)}; ` +
		`HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age=${ONE_YEAR}`;

	return { state, headers: { "Set-Cookie": cookie } };
}

// ---------- consent dialog HTML ---------------------------------------------

export type ConsentDialogOptions = {
	client: ClientInfo | null;
	server: { provider: string; name: string; logo?: string; description?: string };
	state: Record<string, any>;
};

export function renderConsentDialog(
	request: Request,
	opts: ConsentDialogOptions,
): Response {
	const { client, server, state } = opts;

	const encodedState = btoa(JSON.stringify(state));
	const serverName = esc(server.name);
	const description = server.description ? esc(server.description) : "";
	const clientName = client?.clientName ? esc(client.clientName) : "Unknown MCP client";
	const logo = server.logo ? esc(server.logo) : "";
	const clientUri = client?.clientUri ? esc(client.clientUri) : "";
	const policyUri = client?.policyUri ? esc(client.policyUri) : "";
	const tosUri = client?.tosUri ? esc(client.tosUri) : "";
	const contacts =
		client?.contacts && client.contacts.length > 0 ? esc(client.contacts.join(", ")) : "";
	const redirects = (client?.redirectUris || []).map((u) => esc(u));

	const provider = titleCase(server.provider || "Provider");
	const action = new URL(request.url).pathname;

	const detailRow = (label: string, value: string, isLink = false) =>
		`<li class="flex items-start py-3">
			<p class="w-1/3 text-sm font-medium text-gray-700 shrink-0">${label}</p>
			${
				isLink
					? `<a href="${value}" target="_blank" rel="noopener noreferrer" class="w-2/3 text-sm text-indigo-600 hover:underline font-medium truncate">${value}</a>`
					: `<p class="w-2/3 text-sm text-gray-600 break-words">${value}</p>`
			}
		</li>`;

	const html = `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width,initial-scale=1">
	<title>${clientName} — Authorize on ${serverName}</title>
	<script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-50 flex flex-col items-center justify-center min-h-screen p-4 antialiased">
	<div class="w-full max-w-lg">
		<div class="text-center mb-8">
			${logo ? `<img src="${logo}" alt="${serverName}" class="mx-auto h-16 w-16 mb-4 rounded-lg object-contain">` : ""}
			<h1 class="text-2xl sm:text-3xl font-bold text-gray-800">${serverName}</h1>
			${description ? `<p class="mt-2 text-lg text-gray-600">${description}</p>` : ""}
		</div>

		<div class="bg-white border border-gray-200 rounded-xl shadow-sm">
			<div class="p-6">
				<h2 class="text-xl sm:text-2xl font-bold text-gray-800 text-center">${clientName} wants to connect</h2>

				<h3 class="mt-6 text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1 pt-3 border-t border-gray-200">Application details</h3>
				<ul role="list" class="divide-y divide-gray-100">
					${detailRow("Name", clientName)}
					${clientUri ? detailRow("Website", clientUri, true) : ""}
					${policyUri ? detailRow("Privacy Policy", policyUri, true) : ""}
					${tosUri ? detailRow("Terms of Service", tosUri, true) : ""}
					${
						redirects.length
							? `<li class="flex items-start py-3">
								<p class="w-1/3 text-sm font-medium text-gray-700 shrink-0">Redirect URIs</p>
								<div class="w-2/3 text-sm text-gray-600 space-y-1 break-words">
									${redirects.map((u) => `<div>${u}</div>`).join("")}
								</div>
							</li>`
							: ""
					}
					${contacts ? detailRow("Contact", contacts) : ""}
				</ul>

				<p class="mt-6 text-sm text-center text-gray-500">
					Approving will redirect you to <strong>${provider}</strong> to sign in.
				</p>

				<form method="post" action="${action}" class="mt-6">
					<input type="hidden" name="state" value="${encodedState}">
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<button type="button" onclick="window.history.back()" class="w-full py-3 px-4 inline-flex justify-center items-center text-sm font-medium rounded-lg border border-gray-200 bg-white text-gray-700 shadow-sm hover:bg-gray-50">
							Cancel
						</button>
						<button type="submit" class="w-full py-3 px-4 inline-flex justify-center items-center text-sm font-medium rounded-lg border border-transparent bg-indigo-600 text-white hover:bg-indigo-700">
							Continue with ${provider}
						</button>
					</div>
				</form>
			</div>
		</div>

		<p class="text-xs text-gray-500 text-center mt-6">
			Only approve clients you trust. You can revoke access at any time from your account.
		</p>
	</div>
</body>
</html>`;

	return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// ---------- small helpers ---------------------------------------------------

function esc(s: string): string {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function titleCase(s: string): string {
	return s
		.split("-")
		.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
		.join("-");
}
