import "server-only";

import { defineConnectFlow } from "@ingram-tech/nk-auth/connect";
import { z } from "zod";

/**
 * "Link Ingram Cloud": the signed, single-use state cookie between
 * `/internal/connect/ingram-cloud/start` and its callback. Carries the user who
 * started the link (re-checked against the session), the PKCE verifier for the
 * token exchange, and the same-origin path to land on afterwards.
 */
export const icConnect = defineConnectFlow({
	provider: "ingram-cloud",
	data: z.object({
		userId: z.string().min(1),
		verifier: z.string().min(32),
		returnTo: z.string().min(1),
	}),
});
