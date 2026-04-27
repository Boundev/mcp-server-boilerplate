// Registers every tool on the MCP agent. One place to add new ones.

import type { BoundevServer } from "../server";

import { registerPing } from "./ping";
import { registerWordCount } from "./word-count";
import { registerAccountStatus } from "./account-status";
import { registerUnlockReport } from "./unlock-report";
import { registerProInsights } from "./pro-insights";
import { registerUsageMeter } from "./usage-meter";

export function registerTools(agent: BoundevServer) {
	const baseUrl = agent.env.BASE_URL;

	// Free tools — only auth required.
	registerPing(agent);
	registerWordCount(agent);

	// Free tool that surfaces the user's billing status.
	registerAccountStatus(agent, {
		BASE_URL: baseUrl,
		STRIPE_SECRET_KEY: agent.env.STRIPE_SECRET_KEY,
	});

	// One-time payment.
	registerUnlockReport(agent, {
		BASE_URL: baseUrl,
		STRIPE_ONE_TIME_PRICE_ID: agent.env.STRIPE_ONE_TIME_PRICE_ID,
	});

	// Recurring subscription.
	registerProInsights(agent, {
		BASE_URL: baseUrl,
		STRIPE_SUBSCRIPTION_PRICE_ID: agent.env.STRIPE_SUBSCRIPTION_PRICE_ID,
	});

	// Metered subscription (per-call billing after a free quota).
	registerUsageMeter(agent, {
		BASE_URL: baseUrl,
		STRIPE_METERED_PRICE_ID: agent.env.STRIPE_METERED_PRICE_ID,
	});
}
