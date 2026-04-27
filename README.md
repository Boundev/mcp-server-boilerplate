# mcp-server-boilerplate

> A pragmatic starter for shipping a remote **Model Context Protocol** server on Cloudflare Workers — with OAuth sign-in and optional Stripe-paid tools.
> Maintained by [Boundev](https://github.com/Boundev).

## Why this exists

Every "remote MCP server" tutorial starts the same way: spin up a Worker, hand-roll an OAuth flow, glue in Stripe, fight Durable Objects. We were tired of doing it twice. So this repo is the version we wish we'd cloned the first time.

It gives you:

- A working MCP agent class (`BoundevServer`) that runs as a Cloudflare Durable Object.
- OAuth sign-in via **Google** out of the box, with a drop-in **GitHub** handler if you prefer.
- A consent screen the user sees once per client, signed with a cookie so they don't see it again.
- Stripe billing for **one-time**, **subscription**, and **metered** tools — using the official `@stripe/agent-toolkit`.
- A `account_status` tool so your AI clients can tell users *why* something is locked and link them to the Stripe billing portal.

## Tools shipped in the box

| Tool             | Auth required | Billing       | What it does                                              |
| ---------------- | :-----------: | ------------- | --------------------------------------------------------- |
| `ping`           |       ✓       | free          | Sanity-check tool, returns the signed-in user + timestamp |
| `word_count`     |       ✓       | free          | Counts words / lines / characters in a string             |
| `account_status` |       ✓       | free          | Surfaces the user's Stripe subscriptions & portal link    |
| `unlock_report`  |       ✓       | one-time      | Generates a "premium report" after a single payment       |
| `pro_insights`   |       ✓       | subscription  | Subscriber-only insights tool                             |
| `usage_meter`    |       ✓       | metered       | Free quota, then per-call billing                         |

Replace these with your own — the registration pattern in `src/tools/index.ts` makes it a one-liner.

## Project layout

```
src/
	index.ts             # Worker entry. Routes only — no business logic.
	server.ts            # The MCP agent (a Durable Object).
	auth/
		google.ts          # Google OAuth handler
		github.ts          # GitHub OAuth handler (swap-in)
		oauth.ts           # Upstream authorize/token helpers
		consent.ts         # First-time consent dialog + signed-cookie approval
		types.ts
	billing/
		stripe.ts          # Stripe client factory
		webhook.ts         # /webhooks/stripe handler
		messages.ts        # Strings the AI agent sees on payment-required errors
	tools/
		index.ts           # Where every tool gets registered
		ping.ts
		word-count.ts
		account-status.ts
		unlock-report.ts
		pro-insights.ts
		usage-meter.ts
	views/
		home.html
		thanks.html
```

## Quick start

You'll need:

- Node 20+
- A Cloudflare account (with `wrangler` happy: `npx wrangler whoami`)
- Google OAuth credentials (or GitHub — see below)
- A Stripe account (test mode is fine to start)

```bash
git clone https://github.com/Boundev/mcp-server-boilerplate.git
cd mcp-server-boilerplate
npm install
cp .dev.vars.example .dev.vars
# fill in .dev.vars
```

### 1. Create the OAuth KV namespace

```bash
npx wrangler kv namespace create OAUTH_KV
```

Copy the printed `id` into `wrangler.jsonc` under `kv_namespaces`. The binding name **must** stay `OAUTH_KV` — that's what the OAuth provider looks for.

### 2. Set up Google OAuth (default)

In the [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Credentials, create an **OAuth client ID** (Web application). Add this redirect URI:

```
http://localhost:8787/callback/google
```

Drop the client ID/secret into `.dev.vars`.

> Prefer GitHub? In `src/index.ts` swap `GoogleHandler` → `GitHubHandler` and add a redirect URI of `http://localhost:8787/callback/github` to your GitHub OAuth app.

### 3. Set up Stripe

In your Stripe dashboard:

1. Grab a **secret key** (test mode) and put it in `.dev.vars` as `STRIPE_SECRET_KEY`.
2. Create three prices and copy their IDs into `.dev.vars`:
   - One-time price → `STRIPE_ONE_TIME_PRICE_ID`
   - Subscription price → `STRIPE_SUBSCRIPTION_PRICE_ID`
   - Metered (recurring usage) price → `STRIPE_METERED_PRICE_ID`
3. The first time you call `account_status`, Stripe may complain about the **billing portal** not being configured. Open <https://dashboard.stripe.com/test/settings/billing/portal>, save the defaults, and you're set.
4. (Once deployed) point a webhook at `https://<your-worker>.workers.dev/webhooks/stripe`, copy the signing secret into `STRIPE_WEBHOOK_SECRET`.

### 4. Run it

```bash
npm run dev
```

Wrangler will print `http://localhost:8787`. The MCP endpoint is `/sse`.

### 5. Try it from a client

- **Cloudflare AI Playground** — point it at `http://localhost:8787/sse`.
- **Claude Desktop** — Settings → Developer → Edit Config:

```json
{
  "mcpServers": {
    "boundev": {
      "command": "npx",
      "args": ["mcp-remote", "http://localhost:8787/sse"]
    }
  }
}
```

- **Cursor** / other MCP-aware clients — same idea, just point them at `/sse`.

## Adding your own tool

1. Create a new file in `src/tools/`.
2. Export a `register*` function that calls either `agent.server.tool(...)` (free) or `agent.paidTool(...)` (Stripe-gated).
3. Wire it up in `src/tools/index.ts`.

That's it. See `src/tools/word-count.ts` for the simplest example.

## Deploying

```bash
npm run deploy
```

After deploy, set your secrets in production:

```bash
npx wrangler secret put COOKIE_ENCRYPTION_KEY
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put STRIPE_ONE_TIME_PRICE_ID
npx wrangler secret put STRIPE_SUBSCRIPTION_PRICE_ID
npx wrangler secret put STRIPE_METERED_PRICE_ID
```

Then update your OAuth and Stripe redirect/webhook URLs to point at the deployed worker.

## License

MIT — see [LICENSE](./LICENSE).

## Contributing

Issues and PRs welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md).
