/**
 * api/ambassador/stats.js
 * GET /api/ambassador/stats
 */

import {
  AMBASSADOR_SESSION_COOKIE,
  getAmbassadorStatsById,
  getSupabaseAdminClient,
  isAmbassadorEnabled,
  parseCookie,
  verifySessionToken,
} from "../_lib/ambassador.js";
import { sendJson } from "../_lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "Method Not Allowed" });
  }

  if (!isAmbassadorEnabled()) {
    return sendJson(res, 503, { error: "Das Ambassador-Programm ist derzeit deaktiviert." });
  }

  const token = parseCookie(req, AMBASSADOR_SESSION_COOKIE);
  const referralId = verifySessionToken(token);
  if (!referralId) {
    return sendJson(res, 401, { error: "Keine gültige Sitzung vorhanden." });
  }

  try {
    const supabase = getSupabaseAdminClient();
    const stats = await getAmbassadorStatsById(supabase, referralId);
    if (!stats) {
      return sendJson(res, 401, { error: "Keine gültige Sitzung vorhanden." });
    }
    return sendJson(res, 200, { success: true, ...stats });
  } catch (err) {
    console.error("[Ambassador Stats] Error:", err?.message);
    return sendJson(res, 500, { error: "Statistiken konnten nicht geladen werden." });
  }
}
