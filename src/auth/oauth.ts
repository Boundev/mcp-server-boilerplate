// Tiny helpers for talking to upstream OAuth providers.
// Both Google and GitHub handlers use these so we don't repeat ourselves.

type AuthorizeArgs = {
	upstream_url: string;
	client_id: string;
	scope: string;
	redirect_uri: string;
	state?: string;
	hosted_domain?: string;
};

/** Build the upstream `/authorize` URL with all the standard params set. */
export function buildAuthorizeUrl(a: AuthorizeArgs): string {
	const u = new URL(a.upstream_url);
	u.searchParams.set("client_id", a.client_id);
	u.searchParams.set("redirect_uri", a.redirect_uri);
	u.searchParams.set("scope", a.scope);
	u.searchParams.set("response_type", "code");
	if (a.state) u.searchParams.set("state", a.state);
	if (a.hosted_domain) u.searchParams.set("hd", a.hosted_domain);
	return u.href;
}

type ExchangeArgs = {
	upstream_url: string;
	client_id: string;
	client_secret: string;
	code: string | undefined;
	redirect_uri: string;
	grant_type?: string;
};

/**
 * Exchange an auth code for an access token at the upstream `/token` endpoint.
 * Returns `[token, null]` on success or `[null, errorResponse]` on failure so
 * callers can early-return without wrapping in try/catch.
 */
export async function exchangeAuthCode(
	a: ExchangeArgs,
): Promise<[string, null] | [null, Response]> {
	if (!a.code) {
		return [null, new Response("Missing code", { status: 400 })];
	}

	const body: Record<string, string> = {
		client_id: a.client_id,
		client_secret: a.client_secret,
		code: a.code,
		redirect_uri: a.redirect_uri,
	};
	if (a.grant_type) body.grant_type = a.grant_type;

	const res = await fetch(a.upstream_url, {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded",
			Accept: "application/json",
		},
		body: new URLSearchParams(body).toString(),
	});

	if (!res.ok) {
		// Log the body for debugging but don't leak it to the client.
		console.log(await res.text());
		return [null, new Response("Failed to fetch upstream token", { status: res.status })];
	}

	const data = (await res.json()) as {
		access_token?: string;
		error?: string;
		error_description?: string;
	};

	if (typeof data.access_token !== "string" || !data.access_token) {
		const reason = data.error_description || data.error || "missing access_token";
		console.error("Upstream token response was unusable:", data);
		return [null, new Response(`Failed to obtain access token: ${reason}`, { status: 400 })];
	}

	return [data.access_token, null];
}
