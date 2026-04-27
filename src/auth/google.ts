// Google OAuth handler. Mounted by the OAuth provider when `defaultHandler` is GoogleHandler.
//
// Flow:
//   /authorize           -> renders consent dialog
//   POST /authorize      -> redirects to Google
//   /callback/google     -> exchanges code for token, fetches profile, completes auth

import { Hono, type Context } from "hono";
import type { AuthRequest, OAuthHelpers } from "@cloudflare/workers-oauth-provider";

import { buildAuthorizeUrl, exchangeAuthCode } from "./oauth";
import { isClientApproved, parseConsentForm, renderConsentDialog } from "./consent";
import type { AuthProps } from "./types";

const SERVER_NAME = "Boundev MCP Server";
const SERVER_DESCRIPTION =
	"Boundev's open MCP server starter — OAuth-protected tools, with optional Stripe billing.";
const SERVER_LOGO = "https://avatars.githubusercontent.com/u/279683192?s=200&v=4";

const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://accounts.google.com/o/oauth2/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";

type Bindings = Env & { OAUTH_PROVIDER: OAuthHelpers };

const app = new Hono<{ Bindings: Bindings }>();

app.get("/authorize", async (c) => {
	const oauthReq = await c.env.OAUTH_PROVIDER.parseAuthRequest(c.req.raw);
	if (!oauthReq.clientId) return c.text("Invalid request", 400);

	// If we've already approved this client, we *could* skip the consent screen,
	// but showing it once per session is friendlier — leaving the check in place
	// for anyone who wants to flip the behavior on.
	if (await isClientApproved(c.req.raw, oauthReq.clientId, c.env.COOKIE_ENCRYPTION_KEY)) {
		// return redirectToGoogle(c, oauthReq);
	}

	return renderConsentDialog(c.req.raw, {
		client: await c.env.OAUTH_PROVIDER.lookupClient(oauthReq.clientId),
		server: {
			provider: "google",
			name: SERVER_NAME,
			logo: SERVER_LOGO,
			description: SERVER_DESCRIPTION,
		},
		state: { oauthReqInfo: oauthReq },
	});
});

app.post("/authorize", async (c) => {
	const { state, headers } = await parseConsentForm(c.req.raw, c.env.COOKIE_ENCRYPTION_KEY);
	if (!state.oauthReqInfo) return c.text("Invalid request", 400);
	return redirectToGoogle(c, state.oauthReqInfo, headers);
});

function redirectToGoogle(
	c: Context<{ Bindings: Bindings }>,
	oauthReq: AuthRequest,
	extraHeaders: Record<string, string> = {},
) {
	const location = buildAuthorizeUrl({
		upstream_url: GOOGLE_AUTHORIZE_URL,
		scope: "email profile",
		client_id: c.env.GOOGLE_CLIENT_ID,
		redirect_uri: new URL("/callback/google", c.req.raw.url).href,
		state: btoa(JSON.stringify(oauthReq)),
		hosted_domain: c.env.HOSTED_DOMAIN,
	});
	return new Response(null, { status: 302, headers: { ...extraHeaders, location } });
}

app.get("/callback/google", async (c) => {
	const stateParam = c.req.query("state");
	if (!stateParam) return c.text("Missing state", 400);

	const oauthReq = JSON.parse(atob(stateParam)) as AuthRequest;
	if (!oauthReq.clientId) return c.text("Invalid state", 400);

	const [token, errResponse] = await exchangeAuthCode({
		upstream_url: GOOGLE_TOKEN_URL,
		client_id: c.env.GOOGLE_CLIENT_ID,
		client_secret: c.env.GOOGLE_CLIENT_SECRET,
		code: c.req.query("code"),
		redirect_uri: new URL("/callback/google", c.req.url).href,
		grant_type: "authorization_code",
	});
	if (errResponse) return errResponse;

	const profile = await fetch(GOOGLE_USERINFO_URL, {
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!profile.ok) {
		return c.text(`Failed to fetch user info: ${await profile.text()}`, 500);
	}
	const { id, name, email } = (await profile.json()) as {
		id: string;
		name: string;
		email: string;
	};

	const { redirectTo } = await c.env.OAUTH_PROVIDER.completeAuthorization({
		request: oauthReq,
		userId: id,
		metadata: { label: name },
		scope: oauthReq.scope,
		props: {
			name,
			email,
			userEmail: email,
			accessToken: token,
		} satisfies AuthProps,
	});

	return Response.redirect(redirectTo);
});

export { app as GoogleHandler };
