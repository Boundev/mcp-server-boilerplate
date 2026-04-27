import {
	PaymentState,
	experimental_PaidMcpAgent as PaidMcpAgent,
} from "@stripe/agent-toolkit/cloudflare";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { AuthProps } from "./auth/types";
import { registerTools } from "./tools";

type State = PaymentState & {};

// Props are populated by the OAuth handler and made available on `this.props`.
export type AgentProps = AuthProps & {
	BASE_URL: string;
};

/**
 * BoundevServer
 *
 * The MCP agent. It runs as a Cloudflare Durable Object so each user gets
 * their own isolated state (Stripe customer ID, conversation memory, etc.).
 */
export class BoundevServer extends PaidMcpAgent<Env, State, AgentProps> {
	server = new McpServer({
		name: "Boundev MCP Server",
		version: "0.1.0",
	});

	async init() {
		registerTools(this);
	}
}
