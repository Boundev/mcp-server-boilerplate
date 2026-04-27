import Stripe from "stripe";

// Stripe pinned to a recent API version. Bump intentionally so you notice
// breaking changes rather than silently picking up newer behavior.
const STRIPE_API_VERSION = "2025-02-24.acacia" as const;

/** Build a Stripe client wired up with the Workers fetch HTTP client. */
export function getStripe(secretKey: string): Stripe {
	return new Stripe(secretKey, {
		httpClient: Stripe.createFetchHttpClient(),
		apiVersion: STRIPE_API_VERSION as Stripe.LatestApiVersion,
	});
}
