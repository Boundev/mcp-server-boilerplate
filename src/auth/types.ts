/**
 * Auth context attached to every authenticated MCP request.
 *
 * The OAuth handler builds this object after the user signs in upstream
 * (Google/GitHub), encrypts it into the access token, and the provider
 * exposes it as `this.props` on the agent.
 */
export type AuthProps = {
	login?: string;
	name: string;
	email: string;
	userEmail: string;
	accessToken: string;
};
