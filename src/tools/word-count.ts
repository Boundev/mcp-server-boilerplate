// `word_count` — small, but actually useful. Counts words/chars/lines in a string.
// A more realistic free tool than `add` for a starter.

import { z } from "zod";
import type { experimental_PaidMcpAgent as PaidMcpAgent } from "@stripe/agent-toolkit/cloudflare";

export function registerWordCount(agent: PaidMcpAgent<Env, any, any>) {
	agent.server.tool(
		"word_count",
		"Count words, characters, and lines in a block of text.",
		{
			text: z.string().describe("The text to analyze."),
			ignoreWhitespace: z
				.boolean()
				.optional()
				.describe("If true, character count excludes whitespace. Defaults to false."),
		},
		async ({ text, ignoreWhitespace }) => {
			const trimmed = text.trim();
			const words = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
			const lines = text.length === 0 ? 0 : text.split(/\r?\n/).length;
			const characters = ignoreWhitespace ? text.replace(/\s/g, "").length : text.length;

			return {
				content: [
					{
						type: "text",
						text: JSON.stringify({ words, lines, characters }, null, 2),
					},
				],
			};
		},
	);
}
