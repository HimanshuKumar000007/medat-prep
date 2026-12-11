/**
 * api/ambassador/generate.js
 * POST /api/ambassador/generate
 */

import {
  checkRateLimit,
  createAmbassadorReferral,
  getClientIp,
  getSupabaseAdminClient,
  isAmbassadorEnabled,
} from "../_lib/ambassador.js";
import { parseJsonBody, sendJson } from "../_lib/http.js";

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
  const rl = checkRateLimit("amb_generate", ip, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return sendJson(
      res,
      429,
      { error: "Zu viele Anfragen. Bitte versuche es in einigen Minuten erneut." },
      { "Retry-After": String(rl.retryAfterSeconds) }
    );
  }

  try {
    const body = await parseJsonBody(req);
    const termsAccepted = body?.termsAccepted === true;
    const inviteCode = typeof body?.inviteCode === "string" ? body.inviteCode : "";
    const idempotencyKey = typeof body?.idempotencyKey === "string" ? body.idempotencyKey : "";

    const supabase = getSupabaseAdminClient();
    const result = await createAmbassadorReferral({
      supabase,
      termsAccepted,
      inviteCode,
      idempotencyKey,
    });

    return sendJson(res, 201, {
      success: true,
      referral: result,
    });
  } catch (err) {
    const status = err?.statusCode || 500;
    const message =
      status < 500
        ? err.message
        : "Empfehlungslink konnte derzeit nicht erstellt werden.";
    if (status >= 500) {
      console.error("[Ambassador Generate] Error:", err?.message);
    }
    return sendJson(res, status, { error: message });
  }
}
