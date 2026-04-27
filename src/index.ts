import OAuthProvider from "@cloudflare/workers-oauth-provider";

import { GoogleHandler } from "./auth/google";
import { BoundevServer } from "./server";
import { handleStripeWebhook } from "./billing/webhook";
import homeHtml from "./views/home.html";
import thanksHtml from "./views/thanks.html";

// Re-export the Durable Object class so Wrangler can find it.
export { BoundevServer };

// OAuth provider sits in front of the SSE endpoint and the auth routes.
// Swap `defaultHandler` to `GitHubHandler` if you'd rather use GitHub.
const oauth = new OAuthProvider({
	apiRoute: "/sse",
	apiHandler: BoundevServer.mount("/sse") as any,
	defaultHandler: GoogleHandler as any,
	authorizeEndpoint: "/authorize",
	tokenEndpoint: "/token",
	clientRegistrationEndpoint: "/register",
});

const html = (body: string) =>
	new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });

export default {
	async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const { pathname } = new URL(req.url);

		switch (pathname) {
			case "":
			case "/":
				return html(homeHtml as unknown as string);

			case "/payment/success":
				return html(thanksHtml as unknown as string);

			case "/webhooks/stripe":
				return handleStripeWebhook(req, env);
		}

		// Everything else (auth, /sse, /authorize, etc.) goes to the OAuth provider.
		return oauth.fetch(req, env, ctx);
	},
};
