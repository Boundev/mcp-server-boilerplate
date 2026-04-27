// `usage_meter` — example of a metered tool. Each call records a usage event with Stripe.

import { z } from "zod";
import type { experimental_PaidMcpAgent as PaidMcpAgent } from "@stripe/agent-toolkit/cloudflare";

import { METERED_PAYMENT_REQUIRED } from "../billing/messages";

type Env = { STRIPE_METERED_PRICE_ID: string; BASE_URL: string };

export function registerUsageMeter(agent: PaidMcpAgent<any, any, any>, env: Env) {
	if (!env.STRIPE_METERED_PRICE_ID || !env.BASE_URL) {
		throw new Error("usage_meter: STRIPE_METERED_PRICE_ID and BASE_URL are required");
	}

	agent.paidTool(
		"usage_meter",
		"Run a metered task. The first few calls are free; further calls are billed per use.",
		{
			input: z.string().describe("What to process. Replace this with your real input schema."),
		},
		async ({ input }) => ({
			content: [
				{
					type: "text",
					text: `Processed: ${input}`,
				},
			],
		}),
		{
			checkout: {
				success_url: `${env.BASE_URL}/payment/success`,
				line_items: [{ price: env.STRIPE_METERED_PRICE_ID }],
				mode: "subscription",
			},
			meterEvent: "boundev_usage_meter",
			paymentReason:
				"METER INFO: First 3 calls are free, then billed per call. " + METERED_PAYMENT_REQUIRED,
		},
	);
}
