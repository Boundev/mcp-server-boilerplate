// `unlock_report` — example of a tool gated behind a one-time payment.
// Returns a stub "report" payload after the user has paid once.

import { z } from "zod";
import type { experimental_PaidMcpAgent as PaidMcpAgent } from "@stripe/agent-toolkit/cloudflare";

import { PAYMENT_REQUIRED } from "../billing/messages";

type Env = { STRIPE_ONE_TIME_PRICE_ID: string; BASE_URL: string };
type AgentProps = { userEmail: string };

export function registerUnlockReport(
	agent: PaidMcpAgent<any, any, AgentProps>,
	env: Env,
) {
	if (!env.STRIPE_ONE_TIME_PRICE_ID || !env.BASE_URL) {
		throw new Error("unlock_report: STRIPE_ONE_TIME_PRICE_ID and BASE_URL are required");
	}

	agent.paidTool(
		"unlock_report",
		"Generate a one-off premium report on a topic. Single payment, no subscription.",
		{ topic: z.string().describe("What the report should be about.") },
		async ({ topic }) => ({
			content: [
				{
					type: "text",
					text:
						`Premium report on \"${topic}\":\n\n` +
						`This is where your real report-generation logic lives. The Stripe Agent Toolkit ` +
						`will only invoke this handler after a successful one-time payment.`,
				},
			],
		}),
		{
			checkout: {
				success_url: `${env.BASE_URL}/payment/success`,
				line_items: [{ price: env.STRIPE_ONE_TIME_PRICE_ID, quantity: 1 }],
				mode: "payment",
			},
			paymentReason: PAYMENT_REQUIRED,
		},
	);
}
