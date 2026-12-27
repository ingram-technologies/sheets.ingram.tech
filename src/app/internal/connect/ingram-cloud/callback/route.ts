/**
 * GET /internal/connect/ingram-cloud/callback: finish an Ingram Cloud link.
 *
 * The redirect URI registered in the app's client metadata document. IC sends
 * the browser here with `?code&state&iss` (or `?error`). The connect flow
 * matches `state` to the signed cookie `start` set; we check `iss` (RFC 9207),
 * re-check the session against the user who started the link, redeem the code
 * with our `private_key_jwt` assertion, and store the resulting project token
 * exactly as a pasted key is stored: verified, agent provisioned, encrypted.
 * Then back to where the user started, with a one-word status in the query
 * (`?ic=linked|denied|error`) the setup dialog turns into a toast. Only a
 * link whose state cannot be verified lands on the default path.
 */

import { icConnect } from "@/lib/ic-connect";
import {
	DEFAULT_RETURN_PATH,
	exchangeCode,
	icOauthConfig,
	IcOauthError,
	safeReturnPath,
} from "@/lib/ic-oauth";
import { describeIcError, saveInferenceCredential } from "@/lib/inference";
import { getSession } from "@/lib/session";

function back(returnTo: string, status: string, detail?: string | null): Response {
	const u = new URL(returnTo, "https://sheets.invalid");
	u.searchParams.set("ic", status);
	if (detail) u.searchParams.set("detail", detail.slice(0, 160));
	return icConnect.redirect(`${u.pathname}${u.search}`);
}

export async function GET(req: Request): Promise<Response> {
	const cfg = icOauthConfig();
	if (!cfg) {
		return icConnect.clear(
			new Response("Ingram Cloud linking is not configured.", { status: 501 }),
		);
	}

	const result = icConnect.callback(req);
	if (!result.ok) {
		if (result.reason === "invalid_state") {
			return back(
				DEFAULT_RETURN_PATH,
				"error",
				"This link has expired or was started elsewhere. Try again.",
			);
		}
		const failedFrom = safeReturnPath(result.data.returnTo);
		if (result.reason === "missing_code") {
			return back(
				failedFrom,
				"error",
				"Ingram Cloud sent no authorization code.",
			);
		}
		return back(
			failedFrom,
			result.reason === "denied" ? "denied" : "error",
			result.description ?? result.error,
		);
	}
	const { userId, verifier } = result.data;
	const returnTo = safeReturnPath(result.data.returnTo);
	const iss = result.params.get("iss");
	if (iss && iss !== cfg.apiBase) {
		return back(returnTo, "error", "The reply did not come from Ingram Cloud.");
	}

	// The person completing must still be the signed-in user who started the
	// link; the cookie binds the user, the session binds the browser.
	const session = await getSession();
	if (session?.user?.id !== userId) {
		return back(
			returnTo,
			"error",
			"Sign in with the account that started the link, then retry.",
		);
	}

	let token: string;
	try {
		({ token } = await exchangeCode(cfg, verifier, result.code));
	} catch (e) {
		return back(
			returnTo,
			"error",
			e instanceof IcOauthError ? e.message : "Token exchange failed.",
		);
	}

	try {
		await saveInferenceCredential({
			userId,
			token,
			baseUrl:
				cfg.apiBase === "https://api.cloud.ingram.tech" ? null : cfg.apiBase,
			source: "oauth",
		});
	} catch (e) {
		return back(
			returnTo,
			"error",
			`Linked, but setting up the agent failed: ${describeIcError(e)}`,
		);
	}

	return back(returnTo, "linked");
}
