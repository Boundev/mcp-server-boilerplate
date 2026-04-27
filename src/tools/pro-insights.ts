// `pro_insights` — example of a tool gated behind an active subscription.

import { z } from "zod";
import type { experimental_PaidMcpAgent as PaidMcpAgent } from "@stripe/agent-toolkit/cloudflare";

import { PAYMENT_REQUIRED } from "../billing/messages";

type Env = { STRIPE_SUBSCRIPTION_PRICE_ID: string; BASE_URL: string };
type AgentProps = { userEmail: string };

export function registerProInsights(
	agent: PaidMcpAgent<any, any, AgentProps>,
	env: Env,
) {
	if (!env.STRIPE_SUBSCRIPTION_PRICE_ID || !env.BASE_URL) {
		throw new Error("pro_insights: STRIPE_SUBSCRIPTION_PRICE_ID and BASE_URL are required");
	}

	agent.paidTool(
		"pro_insights",
		"Detailed insights on a query. Pro subscription required.",
		{
			query: z.string().describe("What to dig into."),
			depth: z.enum(["short", "deep"]).optional().describe("How thorough the answer should be."),
		},
		async ({ query, depth }) => ({
			content: [
				{
					type: "text",
					text:
						`Pro insights for: ${query}` +
						(depth ? ` (depth: ${depth})` : "") +
						`\n\nReplace this with whatever your subscribers should actually get.`,
				},
			],
		}),
		{
			checkout: {
				success_url: `${env.BASE_URL}/payment/success`,
				line_items: [{ price: env.STRIPE_SUBSCRIPTION_PRICE_ID, quantity: 1 }],
				mode: "subscription",
			},
			paymentReason: PAYMENT_REQUIRED,
		},
	);
}
