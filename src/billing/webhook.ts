// Stripe webhook handler — verifies the signature, then routes a few useful event types.
// In production you'd typically persist the event somewhere; this is intentionally
// minimal so it's clear where to plug your own logic in.

import type Stripe from "stripe";
import { getStripe } from "./stripe";

export async function handleStripeWebhook(req: Request, env: Env): Promise<Response> {
	if (req.method !== "POST") {
		return new Response("Not found", { status: 404 });
	}

	if (!env.STRIPE_WEBHOOK_SECRET || !env.STRIPE_SECRET_KEY) {
		console.error("Stripe webhook called but keys are not configured");
		return new Response("Server configuration error", { status: 500 });
	}

	const signature = req.headers.get("stripe-signature");
	if (!signature) return new Response("No Stripe signature found", { status: 400 });

	const body = await req.text();
	const stripe = getStripe(env.STRIPE_SECRET_KEY);

	let event: Stripe.Event;
	try {
		event = await stripe.webhooks.constructEventAsync(
			body,
			signature,
			env.STRIPE_WEBHOOK_SECRET,
		);
	} catch (err: any) {
		if (err?.type === "StripeSignatureVerificationError") {
			return new Response(
				"Webhook signature verification failed. Check that your STRIPE_WEBHOOK_SECRET matches the signing secret in your Stripe dashboard.",
				{ status: 400 },
			);
		}
		console.error("Webhook error:", err);
		return new Response(`Webhook error: ${err?.message ?? "unknown"}`, { status: 400 });
	}

	console.log(`stripe webhook: ${event.type}`);

	switch (event.type) {
		case "checkout.session.completed": {
			const session = event.data.object as Stripe.Checkout.Session;
			console.log(
				`checkout completed — session=${session.id} customer=${session.customer} status=${session.payment_status}`,
			);
			// TODO: persist that this customer has paid for a particular tool/product.
			break;
		}

		case "customer.subscription.created":
		case "customer.subscription.updated":
		case "customer.subscription.deleted":
		case "customer.subscription.paused":
		case "customer.subscription.resumed": {
			const sub = event.data.object as Stripe.Subscription;
			console.log(
				`${event.type} — subscription=${sub.id} customer=${sub.customer} status=${sub.status}`,
			);
			break;
		}

		case "invoice.payment_succeeded":
		case "invoice.payment_failed": {
			const invoice = event.data.object as Stripe.Invoice;
			console.log(
				`${event.type} — invoice=${invoice.id} customer=${invoice.customer} amount_paid=${invoice.amount_paid}`,
			);
			break;
		}

		default:
			// Don't error on unknown events — Stripe occasionally adds new types.
			console.log(`unhandled stripe event: ${event.type}`);
	}

	return new Response("ok", { status: 200 });
}
