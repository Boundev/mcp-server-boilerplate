// Worker bindings + secret types. Regenerate with `npm run types`.
// Kept small and explicit so it's easy to audit what the Worker actually depends on.

interface Env {
	// Durable Object binding for the MCP agent
	MCP_OBJECT: DurableObjectNamespace;

	// KV namespace used by the OAuth provider
	OAUTH_KV: KVNamespace;

	// Public base URL (e.g. https://mcp.boundev.dev or http://localhost:8787)
	BASE_URL: string;

	// Cookie signing secret
	COOKIE_ENCRYPTION_KEY: string;

	// Google OAuth
	GOOGLE_CLIENT_ID: string;
	GOOGLE_CLIENT_SECRET: string;
	HOSTED_DOMAIN?: string;

	// GitHub OAuth (optional)
	GITHUB_CLIENT_ID?: string;
	GITHUB_CLIENT_SECRET?: string;

	// Stripe
	STRIPE_SECRET_KEY: string;
	STRIPE_WEBHOOK_SECRET: string;
	STRIPE_ONE_TIME_PRICE_ID: string;
	STRIPE_SUBSCRIPTION_PRICE_ID: string;
	STRIPE_METERED_PRICE_ID: string;
}
