# Changelog

All notable changes to this project will be documented here.
The format is loosely based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-04-27
### Added
- Initial public release of the Boundev MCP server boilerplate.
- Cloudflare Worker with a `BoundevServer` Durable Object MCP agent.
- Google + GitHub OAuth handlers, with a shared consent dialog.
- Stripe-paid tool examples: one-time (`unlock_report`), subscription (`pro_insights`), metered (`usage_meter`).
- Free tools: `ping`, `word_count`, and `account_status` for billing introspection.
- Stripe webhook receiver at `/webhooks/stripe`.
- Home and post-checkout landing pages.

