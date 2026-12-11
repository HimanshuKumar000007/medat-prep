/**
 * api/ambassador/lookup.js
 * POST /api/ambassador/lookup
 */

import {
  buildSessionCookieHeader,
  checkRateLimit,
  createSessionToken,
  getClientIp,
  getSupabaseAdminClient,
  isAmbassadorEnabled,
  lookupAmbassadorByPrivateId,
} from "../_lib/ambassador.js";
import { parseJsonBody, sendJson } from "../_lib/http.js";

const GENERIC_INVALID_ERROR = "Die eingegebene private Zugangs-ID ist ungültig.";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method Not Allowed" });
  }

  if (!isAmbassadorEnabled()) {
    return sendJson(res, 503, {
      error: "Das Ambassador-Programm ist derzeit noch nicht aktiviert.",
      code: "AMBASSADOR_DISABLED",
    });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit("amb_lookup", ip, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return sendJson(
      res,
      429,
      { error: "Zu viele fehlgeschlagene Versuche. Bitte warte kurz und versuche es erneut." },
      { "Retry-After": String(rl.retryAfterSeconds) }
    );
  }

  try {
    const body = await parseJsonBody(req);
    const privateAccessId = typeof body?.privateAccessId === "string" ? body.privateAccessId : "";

    const supabase = getSupabaseAdminClient();
    const stats = await lookupAmbassadorByPrivateId(supabase, privateAccessId);

    if (!stats) {
      return sendJson(res, 401, { error: GENERIC_INVALID_ERROR });
    }

    const sessionToken = createSessionToken(stats.referral.id);
    const setCookie = buildSessionCookieHeader(sessionToken, false);

    return sendJson(res, 200, { success: true, ...stats }, { "Set-Cookie": setCookie });
  } catch (err) {
    console.error("[Ambassador Lookup] Error:", err?.message);
    return sendJson(res, 500, { error: "Statistiken konnten nicht geladen werden." });
  }
}
