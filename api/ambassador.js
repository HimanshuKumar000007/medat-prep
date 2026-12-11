/**
 * api/ambassador.js
 *
 * Consolidated Vercel Serverless Function for all /api/ambassador/* routes.
 * Routed via vercel.json rewrite: /api/ambassador/(.*) -> /api/ambassador?action=$1
 * Keeps total Serverless Functions within the Vercel Hobby plan limit (<= 12).
 */

import {
  AMBASSADOR_SESSION_COOKIE,
  adminListReferrals,
  adminRecordManualPayout,
  adminUpdateReferralStatus,
  attributeReferralRegistration,
  buildSessionCookieHeader,
  checkRateLimit,
  createAmbassadorReferral,
  createSessionToken,
  getAmbassadorStatsById,
  getClientIp,
  getSupabaseAdminClient,
  isAmbassadorEnabled,
  lookupAmbassadorByPrivateId,
  parseCookie,
  trackReferralClick,
  verifyAdminAuthorization,
  verifySessionToken,
} from "./_lib/ambassador.js";
import { parseJsonBody, sendJson } from "./_lib/http.js";

const GENERIC_INVALID_ERROR = "Die eingegebene private Zugangs-ID ist ungültig.";

function resolveAction(req) {
  if (req.query?.action) {
    return String(req.query.action).replace(/^\/+/, "").split("/")[0].toLowerCase();
  }
  const url = new URL(req.url || "/api/ambassador", "https://medatprep.at");
  const qAction = url.searchParams.get("action");
  if (qAction) {
    return qAction.replace(/^\/+/, "").split("/")[0].toLowerCase();
  }
  const match = url.pathname.match(/\/api\/ambassador\/([^/?#]+)/i);
  return match ? match[1].toLowerCase() : "";
}

async function handleGenerate(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method Not Allowed" });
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
    const supabase = getSupabaseAdminClient();
    const result = await createAmbassadorReferral({
      supabase,
      termsAccepted: body?.termsAccepted === true,
      inviteCode: typeof body?.inviteCode === "string" ? body.inviteCode : "",
      idempotencyKey: typeof body?.idempotencyKey === "string" ? body.idempotencyKey : "",
    });
    return sendJson(res, 201, { success: true, referral: result });
  } catch (err) {
    const status = err?.statusCode || 500;
    const message =
      status < 500 ? err.message : "Empfehlungslink konnte derzeit nicht erstellt werden.";
    if (status >= 500) console.error("[Ambassador Generate] Error:", err?.message);
    return sendJson(res, status, { error: message });
  }
}

async function handleLookup(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method Not Allowed" });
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

async function handleStats(req, res) {
  if (req.method !== "GET") return sendJson(res, 405, { error: "Method Not Allowed" });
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

async function handleLogout(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method Not Allowed" });
  const clearCookie = buildSessionCookieHeader("", true);
  return sendJson(res, 200, { success: true }, { "Set-Cookie": clearCookie });
}

async function handleTrack(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method Not Allowed" });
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

async function handleAdmin(req, res) {
  if (!verifyAdminAuthorization(req)) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }

  try {
    const supabase = getSupabaseAdminClient();

    if (req.method === "GET") {
      const url = new URL(req.url || "/api/ambassador/admin", "https://medatprep.at");
      const search = url.searchParams.get("search") || "";
      const format = url.searchParams.get("format") || "json";

      const referrals = await adminListReferrals(supabase, { search });

      if (format === "csv") {
        const header =
          "public_code,status,created_at,clicks,registrations,successful_purchases,total_earned_eur,unpaid_eur,paid_eur";
        const rows = referrals.map((r) =>
          [
            r.publicCode,
            r.status,
            r.createdAt,
            r.clicks,
            r.registrations,
            r.successfulPurchases,
            (r.totalEarnedMinor / 100).toFixed(2),
            (r.unpaidMinor / 100).toFixed(2),
            (r.paidMinor / 100).toFixed(2),
          ].join(",")
        );
        const csv = [header, ...rows].join("\n");
        if (res && typeof res.status === "function") {
          res.setHeader("Content-Type", "text/csv; charset=utf-8");
          res.setHeader("Content-Disposition", "attachment; filename=ambassador-referrals.csv");
          res.setHeader("Cache-Control", "no-store, private");
          return res.status(200).send(csv);
        }
        return new Response(csv, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": "attachment; filename=ambassador-referrals.csv",
            "Cache-Control": "no-store, private",
          },
        });
      }

      return sendJson(res, 200, { success: true, referrals });
    }

    if (req.method === "POST") {
      const body = await parseJsonBody(req);
      const action = body?.action;

      if (action === "update_status") {
        const updated = await adminUpdateReferralStatus(supabase, {
          referralId: body?.referralId,
          status: body?.status,
        });
        return sendJson(res, 200, { success: true, referral: updated });
      }

      if (action === "record_payout") {
        const result = await adminRecordManualPayout(supabase, {
          referralId: body?.referralId,
          paymentReference: body?.paymentReference,
          recordedBy: body?.recordedBy,
        });
        return sendJson(res, 200, { success: true, ...result });
      }

      return sendJson(res, 400, { error: "Invalid admin action" });
    }

    return sendJson(res, 405, { error: "Method Not Allowed" });
  } catch (err) {
    console.error("[Ambassador Admin] Error:", err?.message);
    return sendJson(res, 400, { error: err?.message || "Admin operation failed" });
  }
}

export default async function handler(req, res) {
  const action = resolveAction(req);
  switch (action) {
    case "generate":
      return handleGenerate(req, res);
    case "lookup":
      return handleLookup(req, res);
    case "stats":
      return handleStats(req, res);
    case "logout":
      return handleLogout(req, res);
    case "track":
      return handleTrack(req, res);
    case "admin":
      return handleAdmin(req, res);
    default:
      return sendJson(res, 404, { error: "Not Found" });
  }
}
