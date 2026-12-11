/**
 * api/_lib/ambassador.js
 *
 * Isolated business logic for the MedAT Prep Lightweight Ambassador Referral System.
 * All financial calculations use integer minor currency units (EUR cents).
 * No customer PII is ever returned to ambassadors or public endpoints.
 */

import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

export const AMBASSADOR_COMMISSION_MINOR = 800; // €8.00 in EUR cents
export const AMBASSADOR_CURRENCY = "EUR";
export const AMBASSADOR_TERMS_VERSION = "2026-12-v1";
export const AMBASSADOR_ATTRIBUTION_DAYS = 30;
export const AMBASSADOR_SESSION_TTL_SECONDS = 1800; // 30 minutes
export const AMBASSADOR_SESSION_COOKIE = "medat_amb_session";

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 unambiguous chars (5 bits/char)

function getEnv(name, fallback = "") {
  return process.env[name] || process.env[`VITE_${name}`] || fallback;
}

export function isAmbassadorEnabled() {
  return getEnv("AMBASSADOR_ENABLED", "false") === "true";
}

export function getSupabaseAdminClient() {
  const url = getEnv("SUPABASE_URL", "https://vwvacbxbynwiwnnfyjht.supabase.co");
  const key = getEnv("SUPABASE_SERVICE_ROLE_KEY", getEnv("SUPABASE_SERVICE_KEY", ""));
  if (!key) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getTokenPepper() {
  const explicit = process.env.AMBASSADOR_TOKEN_PEPPER;
  if (explicit && explicit.length >= 16) return explicit;
  const serviceKey = getEnv("SUPABASE_SERVICE_ROLE_KEY", "medatprep-ambassador-dev-pepper");
  return crypto.createHash("sha256").update(`ambassador-pepper:${serviceKey}`).digest("hex");
}

function getSessionSecret() {
  const explicit = process.env.AMBASSADOR_SESSION_SECRET;
  if (explicit && explicit.length >= 16) return explicit;
  return crypto.createHash("sha256").update(`ambassador-session:${getTokenPepper()}`).digest("hex");
}

/**
 * Generates a public referral code like "MP7X92".
 */
export function generatePublicCode(length = 4) {
  let suffix = "";
  for (let i = 0; i < length; i++) {
    suffix += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return `MP${suffix}`;
}

/**
 * Generates a cryptographically secure private access ID with 130 bits of entropy (>= 128 bits).
 * Format: MPA-XXXXX-XXXXX-XXXXX-XXXXX-XXXXXX
 */
export function generatePrivateAccessId() {
  let raw = "";
  for (let i = 0; i < 26; i++) {
    raw += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return `MPA-${raw.slice(0, 5)}-${raw.slice(5, 10)}-${raw.slice(10, 15)}-${raw.slice(15, 20)}-${raw.slice(20, 26)}`;
}

export function normalizePrivateAccessId(input) {
  if (typeof input !== "string") return "";
  return input.replace(/[\s-]+/g, "").toUpperCase();
}

export function hashPrivateAccessToken(token) {
  const normalized = normalizePrivateAccessId(token);
  return crypto
    .createHmac("sha256", getTokenPepper())
    .update(normalized)
    .digest("hex");
}

export function normalizePublicCode(code) {
  if (typeof code !== "string") return "";
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

// ============================================================
// In-Memory Rate Limiter & Idempotency Guard
// ============================================================
const rateLimitStore = new Map();
const recentIdempotencyKeys = new Map();

export function checkRateLimit(bucket, ip, maxRequests, windowMs) {
  const now = Date.now();
  const key = `${bucket}:${ip || "unknown"}`;
  const entry = rateLimitStore.get(key);

  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1 };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, remaining: maxRequests - entry.count };
}

export function resetRateLimitsForTest() {
  rateLimitStore.clear();
  recentIdempotencyKeys.clear();
}

export function getClientIp(req) {
  const forwarded =
    (req.headers?.get ? req.headers.get("x-forwarded-for") : req.headers?.["x-forwarded-for"]) || "";
  if (forwarded) {
    return String(forwarded).split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

// ============================================================
// Short-lived Signed HttpOnly Session Cookie
// ============================================================
export function createSessionToken(referralId) {
  const exp = Math.floor(Date.now() / 1000) + AMBASSADOR_SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ rid: referralId, exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed?.rid || !parsed?.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed.rid;
  } catch {
    return null;
  }
}

export function parseCookie(req, name) {
  const header = (req.headers?.get ? req.headers.get("cookie") : req.headers?.cookie) || "";
  const parts = String(header).split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildSessionCookieHeader(token, clear = false) {
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
  const secure = isProd ? "; Secure" : "";
  if (clear) {
    return `${AMBASSADOR_SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
  }
  return `${AMBASSADOR_SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${AMBASSADOR_SESSION_TTL_SECONDS}${secure}`;
}

// ============================================================
// Core Referral Operations
// ============================================================

/**
 * Creates a new AmbassadorReferral record.
 * Returns the public code, public URL, and one-time private access ID.
 */
export async function createAmbassadorReferral({
  supabase,
  termsAccepted,
  inviteCode = "",
  idempotencyKey = "",
}) {
  if (!termsAccepted) {
    const err = new Error("Bitte akzeptiere die Teilnahmebedingungen und Datenschutzhinweise.");
    err.statusCode = 400;
    throw err;
  }

  const requiredInvite = process.env.AMBASSADOR_INVITE_CODE || "";
  if (requiredInvite && inviteCode.trim() !== requiredInvite) {
    const err = new Error("Ungültiger Einladungscode für die Testphase.");
    err.statusCode = 403;
    throw err;
  }

  if (idempotencyKey) {
    const now = Date.now();
    const seenAt = recentIdempotencyKeys.get(idempotencyKey);
    if (seenAt && now - seenAt < 60_000) {
      const err = new Error("Anfrage wird bereits verarbeitet oder wurde gerade ausgeführt.");
      err.statusCode = 409;
      throw err;
    }
    recentIdempotencyKeys.set(idempotencyKey, now);
  }

  const privateAccessId = generatePrivateAccessId();
  const privateAccessTokenHash = hashPrivateAccessToken(privateAccessId);
  const initialStatus =
    process.env.AMBASSADOR_REQUIRE_APPROVAL === "true" ? "PENDING_APPROVAL" : "ACTIVE";

  let created = null;
  let lastError = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const publicCode = generatePublicCode(attempt < 3 ? 4 : 5);
    const { data, error } = await supabase
      .from("medat_ambassador_referrals")
      .insert({
        public_code: publicCode,
        private_access_token_hash: privateAccessTokenHash,
        commission_rate_minor: AMBASSADOR_COMMISSION_MINOR,
        currency: AMBASSADOR_CURRENCY,
        status: initialStatus,
        terms_version: AMBASSADOR_TERMS_VERSION,
        terms_accepted_at: new Date().toISOString(),
      })
      .select("id, public_code, commission_rate_minor, currency, status, created_at")
      .single();

    if (!error && data) {
      created = data;
      break;
    }
    lastError = error;
    // Retry only on unique collision on public_code
    if (error?.code !== "23505") {
      break;
    }
  }

  if (!created) {
    throw new Error(lastError?.message || "Empfehlungslink konnte nicht erstellt werden.");
  }

  return {
    id: created.id,
    publicCode: created.public_code,
    publicUrl: `https://medatprep.at/?ref=${created.public_code}`,
    privateAccessId, // Returned ONCE, never stored in plaintext
    commissionRateMinor: created.commission_rate_minor,
    currency: created.currency,
    status: created.status,
    createdAt: created.created_at,
  };
}

/**
 * Pure statistics & history computation from database rows.
 */
export function computeAmbassadorStats({
  referral,
  events = [],
  commissions = [],
  adjustments = [],
  payouts = [],
}) {
  const clicks = events.filter((e) => e.event_type === "CLICK").length;
  const registrationsList = events.filter((e) => e.event_type === "REGISTRATION");
  const registrations = registrationsList.length;

  const activeCommissions = commissions.filter((c) => c.status !== "REVERSED");
  const successfulPurchases = activeCommissions.length;
  const conversionRate =
    clicks > 0 ? Math.round((successfulPurchases / clicks) * 1000) / 10 : 0;

  let pendingMinor = 0;
  let approvedMinor = 0;
  let paidCommissionMinor = 0;

  const paidCommissionIds = new Set();
  for (const c of commissions) {
    if (c.paid_at) {
      paidCommissionIds.add(c.id);
    }
    if (c.status === "PENDING") pendingMinor += Number(c.amount_minor || 0);
    else if (c.status === "APPROVED") approvedMinor += Number(c.amount_minor || 0);
    else if (c.status === "PAID") paidCommissionMinor += Number(c.amount_minor || 0);
  }

  const paidMinor =
    payouts.length > 0
      ? payouts.reduce((acc, p) => acc + Number(p.amount_minor || 0), 0)
      : paidCommissionMinor;

  // Adjustments on already-paid commissions reduce net balance
  let postPayoutAdjustmentMinor = 0;
  for (const adj of adjustments) {
    if (paidCommissionIds.has(adj.commission_id)) {
      postPayoutAdjustmentMinor += Number(adj.amount_minor || 0);
    }
  }

  const totalEarnedMinor = Math.max(
    0,
    pendingMinor + approvedMinor + paidMinor + postPayoutAdjustmentMinor
  );
  const unpaidMinor = Math.max(0, pendingMinor + approvedMinor + postPayoutAdjustmentMinor);

  // Build anonymous recent referral history (no customer PII!)
  const commissionByUser = new Map();
  for (const c of commissions) {
    if (c.customer_user_id) {
      commissionByUser.set(c.customer_user_id, c);
    }
  }

  const historyItems = [];
  const seenCommIds = new Set();

  // Combine registration events & commissions into anonymous REF-XXX entries
  for (const c of commissions) {
    seenCommIds.add(c.id);
    let statusLabel = "Erfolgreicher Kauf";
    let displayAmountMinor = Number(c.amount_minor || 0);

    if (c.status === "PAID") {
      statusLabel = "Ausgezahlt";
    } else if (c.status === "REVERSED") {
      statusLabel = "Rückerstattet";
      displayAmountMinor = 0;
    }

    historyItems.push({
      sortAt: new Date(c.created_at).getTime(),
      date: c.created_at,
      status: statusLabel,
      statusCode: c.status,
      amountMinor: displayAmountMinor,
    });
  }

  for (const reg of registrationsList) {
    if (reg.customer_user_id && commissionByUser.has(reg.customer_user_id)) {
      // Customer already represented by their purchase/commission row
      continue;
    }
    historyItems.push({
      sortAt: new Date(reg.created_at).getTime(),
      date: reg.created_at,
      status: "Registriert",
      statusCode: "REGISTERED",
      amountMinor: 0,
    });
  }

  // Sort oldest->newest to assign stable anonymous REF-001..REF-NNN, then return newest-first
  historyItems.sort((a, b) => a.sortAt - b.sortAt);
  const numbered = historyItems.map((item, idx) => ({
    referenceId: `REF-${String(idx + 1).padStart(3, "0")}`,
    date: item.date,
    status: item.status,
    statusCode: item.statusCode,
    amountMinor: item.amountMinor,
  }));
  numbered.reverse();

  // Build 14-day activity series for lightweight chart
  const dayBuckets = new Map();
  const today = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(today.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    dayBuckets.set(key, { date: key, clicks: 0, purchases: 0 });
  }
  for (const e of events) {
    if (e.event_type === "CLICK" && e.created_at) {
      const k = String(e.created_at).slice(0, 10);
      if (dayBuckets.has(k)) dayBuckets.get(k).clicks += 1;
    }
  }
  for (const c of activeCommissions) {
    if (c.created_at) {
      const k = String(c.created_at).slice(0, 10);
      if (dayBuckets.has(k)) dayBuckets.get(k).purchases += 1;
    }
  }

  return {
    referral: {
      id: referral.id,
      publicCode: referral.public_code,
      publicUrl: `https://medatprep.at/?ref=${referral.public_code}`,
      commissionRateMinor: referral.commission_rate_minor,
      currency: referral.currency,
      status: referral.status,
      createdAt: referral.created_at,
    },
    kpis: {
      clicks,
      registrations,
      successfulPurchases,
      totalEarnedMinor,
      unpaidMinor,
      paidMinor,
      conversionRate,
    },
    history: numbered.slice(0, 50),
    activity: Array.from(dayBuckets.values()),
  };
}

export async function getAmbassadorStatsById(supabase, referralId) {
  const { data: referral, error: refErr } = await supabase
    .from("medat_ambassador_referrals")
    .select("id, public_code, commission_rate_minor, currency, status, created_at")
    .eq("id", referralId)
    .maybeSingle();

  if (refErr || !referral || referral.status === "DISABLED") {
    return null;
  }

  const [{ data: events }, { data: commissions }, { data: payouts }] = await Promise.all([
    supabase
      .from("medat_referral_events")
      .select("id, event_type, customer_user_id, created_at")
      .eq("ambassador_referral_id", referral.id),
    supabase
      .from("medat_referral_commissions")
      .select("id, customer_user_id, amount_minor, status, created_at, paid_at, reversed_at")
      .eq("ambassador_referral_id", referral.id),
    supabase
      .from("medat_ambassador_payouts")
      .select("id, amount_minor, paid_at")
      .eq("ambassador_referral_id", referral.id),
  ]);

  const commIds = (commissions || []).map((c) => c.id);
  let adjustments = [];
  if (commIds.length > 0) {
    const { data: adjData } = await supabase
      .from("medat_commission_adjustments")
      .select("id, commission_id, amount_minor, reason, created_at")
      .in("commission_id", commIds);
    adjustments = adjData || [];
  }

  return computeAmbassadorStats({
    referral,
    events: events || [],
    commissions: commissions || [],
    adjustments,
    payouts: payouts || [],
  });
}

export async function lookupAmbassadorByPrivateId(supabase, privateAccessId) {
  const normalized = normalizePrivateAccessId(privateAccessId);
  // Minimum sanity check without leaking token format rules
  if (!normalized || normalized.length < 16) {
    return null;
  }

  const tokenHash = hashPrivateAccessToken(normalized);
  const { data: referral, error } = await supabase
    .from("medat_ambassador_referrals")
    .select("id, status")
    .eq("private_access_token_hash", tokenHash)
    .maybeSingle();

  if (error || !referral || referral.status === "DISABLED") {
    return null;
  }

  return getAmbassadorStatsById(supabase, referral.id);
}

// ============================================================
// Tracking & Attribution
// ============================================================

export async function trackReferralClick(supabase, { publicCode, visitorHash = null }) {
  const code = normalizePublicCode(publicCode);
  if (!code) return { valid: false };

  const { data: referral } = await supabase
    .from("medat_ambassador_referrals")
    .select("id, public_code, status")
    .eq("public_code", code)
    .maybeSingle();

  if (!referral || referral.status !== "ACTIVE") {
    return { valid: false };
  }

  await supabase.from("medat_referral_events").insert({
    ambassador_referral_id: referral.id,
    event_type: "CLICK",
    visitor_hash: visitorHash,
  });

  return { valid: true, publicCode: referral.public_code };
}

export async function attributeReferralRegistration(supabase, { publicCode, customerUserId }) {
  const code = normalizePublicCode(publicCode);
  if (!code || !customerUserId) return { attributed: false };

  const { data: referral } = await supabase
    .from("medat_ambassador_referrals")
    .select("id, status")
    .eq("public_code", code)
    .maybeSingle();

  if (!referral || referral.status !== "ACTIVE") {
    return { attributed: false };
  }

  // Check if customer already has a locked attribution (never overwrite silently!)
  const { data: existingAttr } = await supabase
    .from("medat_referral_attributions")
    .select("id, ambassador_referral_id")
    .eq("customer_user_id", customerUserId)
    .maybeSingle();

  if (existingAttr) {
    return { attributed: false, reason: "already_attributed" };
  }

  const { error: attrErr } = await supabase.from("medat_referral_attributions").insert({
    ambassador_referral_id: referral.id,
    customer_user_id: customerUserId,
  });

  if (attrErr) {
    // Unique constraint conflict means another request attributed first
    return { attributed: false, reason: "conflict" };
  }

  await supabase.from("medat_referral_events").insert({
    ambassador_referral_id: referral.id,
    event_type: "REGISTRATION",
    customer_user_id: customerUserId,
  });

  return { attributed: true, ambassadorReferralId: referral.id };
}

// ============================================================
// Payment Commission & Refund Processing (Webhook Integration)
// ============================================================

export async function processReferralPaymentCommission({
  supabase,
  orderId,
  customerUserId,
  paymentReference,
  status,
  amountMinor,
  currency = "EUR",
  environment = "production",
  isTestTransaction = false,
  customData = {},
}) {
  // Feature flag check
  if (!isAmbassadorEnabled()) {
    return { created: false, reason: "feature_disabled" };
  }

  // Only completed or paid orders
  if (status !== "completed" && status !== "paid") {
    return { created: false, reason: "ineligible_status" };
  }

  // Never create commissions for free/zero purchases
  if (!amountMinor || Number(amountMinor) <= 0) {
    return { created: false, reason: "zero_amount" };
  }

  // Never create commissions for test transactions in production
  if (process.env.PADDLE_ENV === "production" && (isTestTransaction || environment === "sandbox")) {
    return { created: false, reason: "test_transaction_in_production" };
  }

  // Self-referral guard
  if (customData?.self_referral === "true" || customData?.self_referral === true) {
    return { created: false, reason: "self_referral" };
  }

  if (!customerUserId || !orderId) {
    return { created: false, reason: "missing_identifiers" };
  }

  // 1. Check idempotency: order_id already commissioned?
  const { data: existingOrderComm } = await supabase
    .from("medat_referral_commissions")
    .select("id")
    .eq("order_id", orderId)
    .maybeSingle();

  if (existingOrderComm) {
    return { created: false, reason: "duplicate_order" };
  }

  // 2. Check customer first-purchase uniqueness
  const { data: existingCustComm } = await supabase
    .from("medat_referral_commissions")
    .select("id")
    .eq("customer_user_id", customerUserId)
    .maybeSingle();

  if (existingCustComm) {
    return { created: false, reason: "customer_already_commissioned" };
  }

  // 3. Resolve attribution from locked ReferralAttribution table
  let attribution = null;
  const { data: attrRow } = await supabase
    .from("medat_referral_attributions")
    .select("ambassador_referral_id, attributed_at")
    .eq("customer_user_id", customerUserId)
    .maybeSingle();

  if (attrRow) {
    attribution = attrRow;
  } else if (customData?.ref_code) {
    // Fallback: if attribution happened right at checkout before registration sync
    const code = normalizePublicCode(customData.ref_code);
    if (code) {
      const { data: refRow } = await supabase
        .from("medat_ambassador_referrals")
        .select("id, status")
        .eq("public_code", code)
        .maybeSingle();
      if (refRow && refRow.status === "ACTIVE") {
        await supabase.from("medat_referral_attributions").insert({
          ambassador_referral_id: refRow.id,
          customer_user_id: customerUserId,
        });
        attribution = { ambassador_referral_id: refRow.id };
      }
    }
  }

  if (!attribution?.ambassador_referral_id) {
    return { created: false, reason: "not_referred" };
  }

  // 4. Verify referral is active and get stored commission rate
  const { data: referral } = await supabase
    .from("medat_ambassador_referrals")
    .select("id, commission_rate_minor, currency, status")
    .eq("id", attribution.ambassador_referral_id)
    .maybeSingle();

  if (!referral || referral.status !== "ACTIVE") {
    return { created: false, reason: "referral_inactive" };
  }

  const commissionMinor = Number(referral.commission_rate_minor ?? AMBASSADOR_COMMISSION_MINOR);

  // 5. Insert commission record (DB unique constraints on order_id and customer_user_id enforce safety)
  const { data: createdComm, error: insertErr } = await supabase
    .from("medat_referral_commissions")
    .insert({
      ambassador_referral_id: referral.id,
      customer_user_id: customerUserId,
      order_id: orderId,
      payment_reference: paymentReference || orderId,
      amount_minor: commissionMinor,
      currency: referral.currency || currency || AMBASSADOR_CURRENCY,
      status: "APPROVED",
      approved_at: new Date().toISOString(),
    })
    .select("id, amount_minor, status")
    .single();

  if (insertErr) {
    if (insertErr.code === "23505") {
      return { created: false, reason: "duplicate_constraint" };
    }
    throw new Error(insertErr.message);
  }

  return {
    created: true,
    commissionId: createdComm.id,
    amountMinor: createdComm.amount_minor,
  };
}

export async function processReferralRefundAdjustment({
  supabase,
  orderId,
  adjustmentId,
  reason = "refund",
}) {
  if (!orderId) return { adjusted: false, reason: "missing_order_id" };

  const { data: commission } = await supabase
    .from("medat_referral_commissions")
    .select("id, amount_minor, status, paid_at")
    .eq("order_id", orderId)
    .maybeSingle();

  if (!commission) {
    return { adjusted: false, reason: "no_commission_for_order" };
  }

  if (commission.status === "REVERSED") {
    return { adjusted: false, reason: "already_reversed" };
  }

  const reversalMinor = -Math.abs(Number(commission.amount_minor || AMBASSADOR_COMMISSION_MINOR));
  const extRef = adjustmentId ? String(adjustmentId) : `rev:${orderId}`;

  // Record auditable financial adjustment (never delete payout history)
  const { error: adjErr } = await supabase.from("medat_commission_adjustments").insert({
    commission_id: commission.id,
    amount_minor: reversalMinor,
    reason: commission.paid_at ? `${reason}_after_payout` : `${reason}_before_payout`,
    external_reference: extRef,
  });

  if (adjErr && adjErr.code === "23505") {
    return { adjusted: false, reason: "duplicate_adjustment" };
  }

  await supabase
    .from("medat_referral_commissions")
    .update({
      status: "REVERSED",
      reversed_at: new Date().toISOString(),
    })
    .eq("id", commission.id);

  return {
    adjusted: true,
    commissionId: commission.id,
    adjustmentMinor: reversalMinor,
  };
}

export async function recordReferralProcessingFailure(supabase, { orderId, customerUserId, eventType, errorMessage, payload }) {
  try {
    await supabase.from("medat_referral_processing_failures").upsert(
      {
        order_id: orderId || `unknown_${Date.now()}`,
        customer_user_id: customerUserId || null,
        event_type: eventType || "unknown",
        error_message: String(errorMessage || "Unknown error").slice(0, 1000),
        payload: payload || {},
        resolved: false,
      },
      { onConflict: "order_id" }
    );
  } catch (err) {
    console.error("[Ambassador] Failed to record processing failure:", err?.message);
  }
}

// ============================================================
// Administrator Controls
// ============================================================

export function verifyAdminAuthorization(req) {
  const expected = process.env.AMBASSADOR_ADMIN_SECRET || "";
  if (!expected || expected.length < 16) return false;

  const authHeader =
    (req.headers?.get ? req.headers.get("authorization") : req.headers?.authorization) || "";
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const provided = match[1].trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function adminListReferrals(supabase, { search = "" } = {}) {
  let query = supabase
    .from("medat_ambassador_referrals")
    .select("id, public_code, commission_rate_minor, currency, status, terms_version, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  const normalizedSearch = normalizePublicCode(search);
  if (normalizedSearch) {
    query = query.ilike("public_code", `%${normalizedSearch}%`);
  }

  const { data: referrals, error } = await query;
  if (error) throw new Error(error.message);

  const results = [];
  for (const r of referrals || []) {
    const stats = await getAmbassadorStatsById(supabase, r.id);
    if (stats) {
      results.push({
        id: r.id,
        publicCode: r.public_code,
        status: r.status,
        createdAt: r.created_at,
        clicks: stats.kpis.clicks,
        registrations: stats.kpis.registrations,
        successfulPurchases: stats.kpis.successfulPurchases,
        totalEarnedMinor: stats.kpis.totalEarnedMinor,
        unpaidMinor: stats.kpis.unpaidMinor,
        paidMinor: stats.kpis.paidMinor,
      });
    }
  }
  return results;
}

export async function adminUpdateReferralStatus(supabase, { referralId, status }) {
  const allowed = ["ACTIVE", "PAUSED", "PENDING_APPROVAL", "DISABLED"];
  if (!allowed.includes(status)) {
    throw new Error("Invalid referral status");
  }
  const { data, error } = await supabase
    .from("medat_ambassador_referrals")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", referralId)
    .select("id, public_code, status")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function adminRecordManualPayout(
  supabase,
  { referralId, paymentReference, recordedBy }
) {
  if (!referralId || !paymentReference || !recordedBy) {
    throw new Error("referralId, paymentReference, and recordedBy are required");
  }

  // Fetch unpaid APPROVED/PENDING commissions for this referral
  const { data: unpaidComms, error: fetchErr } = await supabase
    .from("medat_referral_commissions")
    .select("id, amount_minor")
    .eq("ambassador_referral_id", referralId)
    .in("status", ["PENDING", "APPROVED"])
    .is("payout_id", null);

  if (fetchErr) throw new Error(fetchErr.message);
  if (!unpaidComms || unpaidComms.length === 0) {
    throw new Error("Keine offenen Provisionen für diese Auszahlung vorhanden.");
  }

  const totalMinor = unpaidComms.reduce((sum, c) => sum + Number(c.amount_minor || 0), 0);
  if (totalMinor <= 0) {
    throw new Error("Auszahlungsbetrag muss größer als 0 sein.");
  }

  const nowIso = new Date().toISOString();
  const { data: payout, error: payoutErr } = await supabase
    .from("medat_ambassador_payouts")
    .insert({
      ambassador_referral_id: referralId,
      amount_minor: totalMinor,
      currency: AMBASSADOR_CURRENCY,
      payment_reference: paymentReference,
      recorded_by: recordedBy,
      paid_at: nowIso,
    })
    .select("id, amount_minor, payment_reference, paid_at")
    .single();

  if (payoutErr) throw new Error(payoutErr.message);

  const commIds = unpaidComms.map((c) => c.id);
  const { error: updErr } = await supabase
    .from("medat_referral_commissions")
    .update({
      status: "PAID",
      payout_id: payout.id,
      paid_at: nowIso,
    })
    .in("id", commIds)
    .is("payout_id", null);

  if (updErr) throw new Error(updErr.message);

  return {
    payout,
    commissionsPaidCount: commIds.length,
  };
}
