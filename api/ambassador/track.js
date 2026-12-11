/**
 * api/ambassador/track.js
 * POST /api/ambassador/track
 * Handles consent-aware CLICK validation and REGISTRATION attribution.
 */

import {
  attributeReferralRegistration,
  checkRateLimit,
  getClientIp,
  getSupabaseAdminClient,
  isAmbassadorEnabled,
  trackReferralClick,
} from "../_lib/ambassador.js";
import { parseJsonBody, sendJson } from "../_lib/http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method Not Allowed" });
  }

  // Graceful no-op when disabled so ordinary site usage is never affected
  if (!isAmbassadorEnabled()) {
    return sendJson(res, 200, { success: false, disabled: true });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit("amb_track", ip, 60, 15 * 60 * 1000);
  if (!rl.allowed) {
    return sendJson(res, 200, { success: false, rateLimited: true });
  }

  try {
    const body = await parseJsonBody(req);
    const action = body?.action;
    const code = typeof body?.code === "string" ? body.code : "";
    const supabase = getSupabaseAdminClient();

    if (action === "click") {
      const visitorHash = typeof body?.visitorHash === "string" ? body.visitorHash.slice(0, 64) : null;
      const result = await trackReferralClick(supabase, { publicCode: code, visitorHash });
      return sendJson(res, 200, { success: true, ...result });
    }

    if (action === "registration") {
      const customerUserId = typeof body?.customerUserId === "string" ? body.customerUserId : "";
      const result = await attributeReferralRegistration(supabase, {
        publicCode: code,
        customerUserId,
      });
      return sendJson(res, 200, { success: true, ...result });
    }

    return sendJson(res, 400, { error: "Ungültige Aktion." });
  } catch (err) {
    console.warn("[Ambassador Track] Non-fatal error:", err?.message);
    return sendJson(res, 200, { success: false });
  }
}
