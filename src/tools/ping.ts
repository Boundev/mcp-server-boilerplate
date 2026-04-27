// `ping` — the simplest possible authenticated tool.
// Useful for verifying that auth is wired up and the user's identity is reaching the agent.

import { z } from "zod";
import type { experimental_PaidMcpAgent as PaidMcpAgent } from "@stripe/agent-toolkit/cloudflare";

export function registerPing(agent: PaidMcpAgent<Env, any, any>) {
	agent.server.tool(
		"ping",
		"Health check. Returns the server name, the signed-in user, and the current timestamp.",
		{ message: z.string().optional().describe("Optional echo string.") },
		async ({ message }) => {
			const user = (agent as any).props?.userEmail || "anonymous";
			const reply = {
				ok: true,
				server: "boundev-mcp-server",
				user,
				timestamp: new Date().toISOString(),
				echo: message ?? null,
			};
			return { content: [{ type: "text", text: JSON.stringify(reply, null, 2) }] };
		},
	);
}
