/**
 * GET /internal/connect/ingram-cloud/start?return=/w/wb_…: begin linking the
 * signed-in user's Ingram Cloud organization (an IC app grant,
 * cloud.ingram.tech #261).
 *
 * Session-gated: the user id, a fresh PKCE verifier and the same-origin path to
 * return to go into the connect flow's signed, short-lived cookie
 * (`@/lib/ic-connect`). Then the browser goes to IC's authorize endpoint, whose
 * console handles sign-in/sign-up, org choice and consent, and sends it back to
 * `../callback`. See docs/architecture.md.
 */

import { createPkce } from "@ingram-tech/nk-auth/connect";
import { redirect } from "next/navigation";

import { icConnect } from "@/lib/ic-connect";
import { authorizeUrl, icOauthConfig, safeReturnPath } from "@/lib/ic-oauth";
import { getSession } from "@/lib/session";

export async function GET(request: Request): Promise<Response> {
	const cfg = icOauthConfig();
	if (!cfg) {
		return new Response("Ingram Cloud linking is not configured.", { status: 501 });
	}
	const returnTo = safeReturnPath(new URL(request.url).searchParams.get("return"));
	const session = await getSession();
	if (!session?.user?.id) {
		redirect(`/login?next=${encodeURIComponent(returnTo)}`);
	}
	const pkce = createPkce();
	return icConnect.start({
		data: { userId: session.user.id, verifier: pkce.verifier, returnTo },
		authorizeUrl: (state) =>
			authorizeUrl(cfg, { state, challenge: pkce.challenge }),
	});
}
