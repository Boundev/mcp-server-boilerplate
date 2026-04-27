// GitHub OAuth handler. Symmetric with `google.ts` — same shape, different provider.
// Wire it up in `src/index.ts` by changing `defaultHandler` to `GitHubHandler`.

import { Hono, type Context } from "hono";
import { Octokit } from "octokit";
import type { AuthRequest, OAuthHelpers } from "@cloudflare/workers-oauth-provider";

import { buildAuthorizeUrl, exchangeAuthCode } from "./oauth";
import { isClientApproved, parseConsentForm, renderConsentDialog } from "./consent";
import type { AuthProps } from "./types";

const SERVER_NAME = "Boundev MCP Server";
const SERVER_DESCRIPTION =
	"Boundev's open MCP server starter — OAuth-protected tools, with optional Stripe billing.";

const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";

type Bindings = Env & { OAUTH_PROVIDER: OAuthHelpers };

const app = new Hono<{ Bindings: Bindings }>();

app.get("/authorize", async (c) => {
	const oauthReq = await c.env.OAUTH_PROVIDER.parseAuthRequest(c.req.raw);
	if (!oauthReq.clientId) return c.text("Invalid request", 400);

	if (await isClientApproved(c.req.raw, oauthReq.clientId, c.env.COOKIE_ENCRYPTION_KEY)) {
		// already-approved clients can skip the dialog if you want; left disabled by default
	}

	return renderConsentDialog(c.req.raw, {
		client: await c.env.OAUTH_PROVIDER.lookupClient(oauthReq.clientId),
		server: { provider: "github", name: SERVER_NAME, description: SERVER_DESCRIPTION },
		state: { oauthReqInfo: oauthReq },
	});
});

app.post("/authorize", async (c) => {
	const { state, headers } = await parseConsentForm(c.req.raw, c.env.COOKIE_ENCRYPTION_KEY);
	if (!state.oauthReqInfo) return c.text("Invalid request", 400);
	return redirectToGitHub(c, state.oauthReqInfo, headers);
});

function redirectToGitHub(
	c: Context<{ Bindings: Bindings }>,
	oauthReq: AuthRequest,
	extra: Record<string, string> = {},
) {
	const location = buildAuthorizeUrl({
		upstream_url: GITHUB_AUTHORIZE_URL,
		scope: "read:user user:email",
		client_id: c.env.GITHUB_CLIENT_ID || "",
		redirect_uri: new URL("/callback/github", c.req.raw.url).href,
		state: btoa(JSON.stringify(oauthReq)),
	});
	return new Response(null, { status: 302, headers: { ...extra, location } });
}

app.get("/callback/github", async (c) => {
	const stateParam = c.req.query("state");
	if (!stateParam) return c.text("Missing state", 400);

	const oauthReq = JSON.parse(atob(stateParam)) as AuthRequest;
	if (!oauthReq.clientId) return c.text("Invalid state", 400);

	const [token, errResponse] = await exchangeAuthCode({
		upstream_url: GITHUB_TOKEN_URL,
		client_id: c.env.GITHUB_CLIENT_ID || "",
		client_secret: c.env.GITHUB_CLIENT_SECRET || "",
		code: c.req.query("code"),
		redirect_uri: new URL("/callback/github", c.req.url).href,
	});
	if (errResponse) return errResponse;

	const octokit = new Octokit({ auth: token });
	const { data: user } = await octokit.rest.users.getAuthenticated();

	const { redirectTo } = await c.env.OAUTH_PROVIDER.completeAuthorization({
		request: oauthReq,
		userId: String(user.id),
		metadata: { label: user.name || user.login },
		scope: oauthReq.scope,
		props: {
			login: user.login,
			name: user.name || user.login,
			email: user.email || "",
			userEmail: user.email || "",
			accessToken: token,
		} satisfies AuthProps,
	});

	return Response.redirect(redirectTo);
});

export { app as GitHubHandler };
