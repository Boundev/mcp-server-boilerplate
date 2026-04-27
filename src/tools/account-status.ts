// `account_status` — looks up the signed-in user's Stripe customer record and reports
// active subscriptions, recent one-time payments, and a billing-portal link.
//
// This is the single most useful free tool to ship with a paid MCP server, because it
// gives the calling AI a clean way to tell users *why* something is locked or how to
// manage their billing.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { experimental_PaidMcpAgent as PaidMcpAgent } from "@stripe/agent-toolkit/cloudflare";
import type Stripe from "stripe";

import { getStripe } from "../billing/stripe";

type Env = { BASE_URL: string; STRIPE_SECRET_KEY: string };

type Subscription = {
	id: string;
	status: string;
	items: { productName: string; productId: string }[];
	current_period_end?: number;
	cancel_at_period_end?: boolean;
	cancel_at?: number | null;
	ended_at?: number | null;
};

type OneTimePayment = {
	id: string;
	amount: number;
	currency: string;
	status: string;
	description: string | null;
	created: number;
	receipt_url: string | null;
};

type Response = {
	userEmail?: string | null;
	stripeCustomerId?: string | null;
	subscriptions?: Subscription[];
	oneTimePayments?: OneTimePayment[];
	billingPortal?: { url: string | null; message: string };
	statusMessage?: string;
	error?: string;
	isError?: boolean;
	agentInstructions?: string;
};

export function registerAccountStatus(agent: PaidMcpAgent<any, any, any>, env: Env) {
	const stripe = getStripe(env.STRIPE_SECRET_KEY);

	(agent.server as McpServer).tool(
		"account_status",
		"Check the signed-in user's billing status: active subscriptions, recent one-time charges, and a billing-portal link.",
		{},
		async () => {
			const out: Response = {};

			try {
				const customerId = await resolveCustomerId(stripe, agent, out);
				if (!customerId) {
					return text(out);
				}

				out.stripeCustomerId = customerId;

				out.subscriptions = await loadSubscriptions(stripe, customerId);
				out.oneTimePayments = await loadOneTimePayments(stripe, customerId);
				out.billingPortal = await loadBillingPortal(stripe, customerId, env.BASE_URL);
				out.statusMessage = summarize(out);
				out.agentInstructions = instructForAgent(out);

				return text(out);
			} catch (err: any) {
				return text({
					error: `account_status failed: ${err?.message ?? "unknown"}`,
					isError: true,
				});
			}
		},
	);
}

// ---------- helpers (kept as small private functions for readability) -------

function text(payload: Response) {
	return {
		content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
	};
}

async function resolveCustomerId(
	stripe: Stripe,
	agent: PaidMcpAgent<any, any, any>,
	out: Response,
): Promise<string | null> {
	let userEmail = (agent as any).props?.userEmail as string | undefined;
	let customerId: string | null = (agent as any).state?.stripe?.customerId ?? null;

	// If we have a customerId but no email yet, try to backfill from Stripe.
	if (customerId && !userEmail) {
		try {
			const customer = await stripe.customers.retrieve(customerId);
			if (customer && !("deleted" in customer && customer.deleted) && "email" in customer) {
				userEmail = customer.email ?? undefined;
			}
		} catch {
			// non-fatal: we still have the id even if the lookup fails
		}
	}

	// Otherwise, look the customer up by email.
	if (!customerId && userEmail) {
		try {
			const customers = await stripe.customers.list({ email: userEmail, limit: 1 });
			customerId = customers.data[0]?.id ?? null;
		} catch (err: any) {
			out.error = `Error finding Stripe customer for email ${userEmail}: ${err.message}`;
			out.isError = true;
			return null;
		}
	}

	out.userEmail = userEmail ?? null;

	if (!customerId) {
		const detail = userEmail
			? `No customer record was found for ${userEmail}. Have you completed a checkout before?`
			: "Your email isn't available to the agent and no customer ID is in your session state.";
		out.statusMessage = `Could not identify a Stripe customer. ${detail}`;
		out.isError = true;
		out.agentInstructions = userEmail
			? `AI_AGENT_ACTION: Tell the user no Stripe customer exists for ${userEmail}. Suggest signing in with the email they used at checkout.`
			: "AI_AGENT_ACTION: Tell the user their email isn't available, so billing status can't be checked. Ask them to log in again.";
		return null;
	}

	return customerId;
}

async function loadSubscriptions(stripe: Stripe, customerId: string): Promise<Subscription[]> {
	const { data } = await stripe.subscriptions.list({
		customer: customerId,
		status: "active",
		limit: 10,
	});

	return Promise.all(
		data.map(async (sub) => {
			const items = await Promise.all(
				sub.items.data.map(async (item) => {
					const productId =
						typeof item.price.product === "string" ? item.price.product : "N/A";

					let productName = "Unknown Product";
					if (typeof item.price.product === "string") {
						try {
							const product = await stripe.products.retrieve(item.price.product);
							productName = product.name || productName;
						} catch (e: any) {
							productName = `Could not load product (id: ${productId}): ${e.message}`;
						}
					}
					return { productName, productId };
				}),
			);

			return {
				id: sub.id,
				status: sub.status,
				items,
				current_period_end: sub.current_period_end,
				cancel_at_period_end: sub.cancel_at_period_end,
				cancel_at: sub.cancel_at,
				ended_at: sub.ended_at,
			};
		}),
	);
}

async function loadOneTimePayments(
	stripe: Stripe,
	customerId: string,
): Promise<OneTimePayment[]> {
	try {
		const { data } = await stripe.charges.list({ customer: customerId, limit: 20 });

		// Filter out subscription invoice charges and refunded ones — what's left
		// is a reasonable approximation of standalone purchases.
		return data
			.filter((c) => c.paid && !c.refunded && !c.invoice)
			.map((c) => ({
				id: c.id,
				amount: c.amount,
				currency: c.currency,
				status: c.status,
				description: c.description ?? null,
				created: c.created,
				receipt_url: c.receipt_url ?? null,
			}));
	} catch {
		return [];
	}
}

async function loadBillingPortal(
	stripe: Stripe,
	customerId: string,
	baseUrl: string,
): Promise<{ url: string | null; message: string }> {
	if (!baseUrl) {
		return { url: null, message: "BASE_URL not configured — billing portal link is unavailable." };
	}

	try {
		const session = await stripe.billingPortal.sessions.create({
			customer: customerId,
			return_url: `${baseUrl}/`,
		});
		if (session.url) {
			return { url: session.url, message: "Manage subscriptions and payment methods here." };
		}
		return { url: null, message: "Stripe didn't return a portal URL." };
	} catch (err: any) {
		if (err?.message?.includes("No configuration provided")) {
			return {
				url: null,
				message: `Stripe billing portal isn't configured yet: ${err.message}`,
			};
		}
		return { url: null, message: "Couldn't create a billing portal session right now." };
	}
}

function summarize(out: Response): string {
	const parts: string[] = [];
	const subs = out.subscriptions?.length ?? 0;
	const charges = out.oneTimePayments?.length ?? 0;
	parts.push(subs ? `${subs} active subscription(s).` : "No active subscriptions.");
	parts.push(charges ? `${charges} one-time payment(s).` : "No one-time payments.");
	return parts.join(" ");
}

function instructForAgent(out: Response): string {
	const endingOrCancelled = (out.subscriptions ?? []).some(
		(s) => s.cancel_at_period_end || (s.status !== "active" && s.ended_at),
	);

	let msg =
		"AI_AGENT_ACTION: Present the user's subscription details (userEmail, subscriptions) in Markdown. " +
		"Do NOT show the stripeCustomerId or subscription productIds. " +
		"For each subscription, state status and product name. " +
		"If `ended_at` is set, mention that date. If `cancel_at_period_end` is true and `cancel_at` is set, " +
		"state the cancellation date. Otherwise show the renewal date from `current_period_end`. " +
		"All dates are Unix timestamps — convert to a human-readable form. ";

	if (out.oneTimePayments?.length) {
		msg +=
			"Also list one-time payments with description, currency-formatted amount, status, and date. " +
			"Include the receipt URL if available. ";
	}

	const portalUrl = out.billingPortal?.url;
	if (portalUrl) {
		msg += endingOrCancelled
			? "Some subscriptions are ending or cancelled. "
			: "";
		msg +=
			"A billing portal is available. Ask the user: 'Open the billing portal?' " +
			`If yes, run the OS-appropriate command to open ${portalUrl} in their browser.`;
	} else if (out.billingPortal?.message) {
		msg += `Inform the user: '${out.billingPortal.message}'.`;
	}

	return msg;
}
