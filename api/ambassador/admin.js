/**
 * api/ambassador/admin.js
 * GET /api/ambassador/admin (list/search referrals or export CSV)
 * POST /api/ambassador/admin (update status or record manual payout)
 * Protected by Bearer AMBASSADOR_ADMIN_SECRET. Never exposes private access tokens.
 */

import {
  adminListReferrals,
  adminRecordManualPayout,
  adminUpdateReferralStatus,
  getSupabaseAdminClient,
  verifyAdminAuthorization,
} from "../_lib/ambassador.js";
import { parseJsonBody, sendJson } from "../_lib/http.js";

export default async function handler(req, res) {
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
        const header = "public_code,status,created_at,clicks,registrations,successful_purchases,total_earned_eur,unpaid_eur,paid_eur";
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
