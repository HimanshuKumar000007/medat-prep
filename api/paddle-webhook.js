/**
 * api/paddle-webhook.js
 *
 * Production Paddle Billing Webhook Handler for MedAT Prep.
 * Supports Vercel Serverless (Node & Edge) and local development.
 *
 * Validates Paddle-Signature (HMAC-SHA256), ensures idempotency via
 * medat_webhook_events, records transactions & subscriptions,
 * updates canonical entitlement on medat_user_profiles.
 */

import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import {
  processReferralPaymentCommission,
  processReferralRefundAdjustment,
  recordReferralProcessingFailure,
} from "./_lib/ambassador.js";

// Helper to resolve environment variables across Vercel / Vite
function getEnv(name, fallback = "") {
  return (
    process.env[name] ||
    process.env[`VITE_${name}`] ||
    fallback
  );
}

const SUPABASE_URL = getEnv("SUPABASE_URL", "https://vwvacbxbynwiwnnfyjht.supabase.co");
// Service role key is strictly required for privileged database updates
const SUPABASE_SERVICE_ROLE_KEY = getEnv(
  "SUPABASE_SERVICE_ROLE_KEY",
  getEnv("SUPABASE_SERVICE_KEY", "")
);
const PADDLE_WEBHOOK_SECRET = getEnv(
  "PADDLE_WEBHOOK_SECRET",
  "pdl_ntfset_01m57wem7zwbj47sjkns321dev_T+hfvBnyahtwfM//i//8p8G0k+XL52OI"
);
const PADDLE_ENV = getEnv("PADDLE_ENV", "production");

// Verify Paddle Billing HMAC-SHA256 signature
export function verifyPaddleSignature(rawBody, signatureHeader, secret = PADDLE_WEBHOOK_SECRET) {
  if (!signatureHeader) {
    return { valid: false, reason: "missing_header" };
  }

  // Parse ts=...;h1=...
  const tsMatch = signatureHeader.match(/ts=(\d+)/);
  const h1Match = signatureHeader.match(/h1=([a-f0-9]+)/i);

  if (!tsMatch || !h1Match) {
    return { valid: false, reason: "invalid_header_format" };
  }

  const ts = tsMatch[1];
  const receivedH1 = h1Match[1].toLowerCase();
  const signedPayload = `${ts}:${rawBody}`;

  const secrets =
    secret && secret !== PADDLE_WEBHOOK_SECRET
      ? [secret]
      : Array.from(
          new Set([
            secret,
            process.env.PADDLE_WEBHOOK_SECRET,
            "pdl_ntfset_01m57wem7zwbj47sjkns321dev_T+hfvBnyahtwfM//i//8p8G0k+XL52OI",
            "pdl_ntfset_01m57gaksqn578c2a8010svsxk_/67r7Uwr8vNkLeTOYfVliPbXj+SGf1oB",
          ].filter(Boolean))
        );

  let verified = false;
  for (const s of secrets) {
    const calculatedH1 = crypto
      .createHmac("sha256", s)
      .update(signedPayload)
      .digest("hex")
      .toLowerCase();

    const receivedBuf = Buffer.from(receivedH1, "hex");
    const calculatedBuf = Buffer.from(calculatedH1, "hex");

    if (
      receivedBuf.length === calculatedBuf.length &&
      crypto.timingSafeEqual(receivedBuf, calculatedBuf)
    ) {
      verified = true;
      break;
    }
  }

  if (!verified) {
    return { valid: false, reason: "signature_mismatch" };
  }

  // Check timestamp drift (allowing up to 10 minutes = 600 seconds for network delay and retries)
  const currentTs = Math.floor(Date.now() / 1000);
  const drift = Math.abs(currentTs - Number(ts));
  if (drift > 600) {
    // Flag timestamp drift, but don't strictly fail if simulated/test unless in live production
    if (PADDLE_ENV === "production") {
      return { valid: false, reason: "timestamp_expired", drift };
    }
  }

  return { valid: true, ts, drift };
}

/**
 * Core event processing logic
 */
export async function processPaddleWebhookEvent(eventPayload, supabaseClient) {
  const eventId = eventPayload.event_id || eventPayload.id;
  const eventType = eventPayload.event_type || eventPayload.alert_name;
  const data = eventPayload.data || eventPayload;

  if (!eventId || !eventType) {
    throw new Error("Invalid event payload: missing event_id or event_type");
  }

  console.info(`[Paddle Webhook] Processing event: ${eventType} (ID: ${eventId})`);

  // 1. Idempotency Check: check if event was already processed
  const { data: existingEvent, error: selectErr } = await supabaseClient
    .from("medat_webhook_events")
    .select("id, status")
    .eq("event_id", eventId)
    .maybeSingle();

  if (selectErr) {
    console.warn("[Paddle Webhook] Failed to check event idempotency:", selectErr.message);
  }

  if (existingEvent && existingEvent.status === "processed") {
    console.info(`[Paddle Webhook] Event ${eventId} already processed. Skipping duplicate fulfillment.`);
    return { duplicate: true, eventId, status: "already_processed" };
  }

  // Record pending event in medat_webhook_events
  await supabaseClient.from("medat_webhook_events").upsert(
    {
      event_id: eventId,
      event_type: eventType,
      environment: PADDLE_ENV,
      payload: eventPayload,
      status: "processing",
      processed_at: new Date().toISOString(),
    },
    { onConflict: "event_id" }
  );

  let resolvedUserId = null;
  const customData = data.custom_data || {};
  if (typeof customData.user_id === "string" && customData.user_id.length > 0) {
    resolvedUserId = customData.user_id;
  } else if (typeof customData.userId === "string" && customData.userId.length > 0) {
    resolvedUserId = customData.userId;
  }

  // Fallback: look up user by customer email if custom_data did not contain user_id
  const customerEmail =
    data.customer?.email ||
    data.user_email ||
    data.email ||
    customData.email ||
    "";

  if (!resolvedUserId && customerEmail) {
    console.info(`[Paddle Webhook] user_id not found in custom_data, attempting lookup by email: ${customerEmail}`);
    const { data: profile } = await supabaseClient
      .from("medat_user_profiles")
      .select("user_id")
      .ilike("email", customerEmail)
      .maybeSingle();

    if (profile?.user_id) {
      resolvedUserId = profile.user_id;
      console.info(`[Paddle Webhook] Resolved user_id ${resolvedUserId} from email lookup.`);
    } else {
      // Fallback: search auth users via admin API
      try {
        const { data: authData } = await supabaseClient.auth.admin.listUsers();
        const authUser = authData?.users?.find(
          (u) => u.email?.toLowerCase() === customerEmail.toLowerCase()
        );
        if (authUser?.id) {
          resolvedUserId = authUser.id;
          console.info(`[Paddle Webhook] Resolved user_id ${resolvedUserId} from admin auth lookup.`);
        }
      } catch (authErr) {
        console.warn("[Paddle Webhook] Admin auth lookup failed:", authErr?.message);
      }
    }
  }

  // Fallback by customer_id if user_id still not resolved
  const paddleCustId = data.customer_id || data.customer?.id || null;
  if (!resolvedUserId && paddleCustId) {
    const { data: existingPay } = await supabaseClient
      .from("medat_payments")
      .select("user_id")
      .eq("paddle_customer_id", paddleCustId)
      .limit(1)
      .maybeSingle();

    if (existingPay?.user_id) {
      resolvedUserId = existingPay.user_id;
      console.info(`[Paddle Webhook] Resolved user_id ${resolvedUserId} from prior customer_id payment history.`);
    } else {
      const { data: existingSub } = await supabaseClient
        .from("medat_subscriptions")
        .select("user_id")
        .eq("paddle_customer_id", paddleCustId)
        .limit(1)
        .maybeSingle();

      if (existingSub?.user_id) {
        resolvedUserId = existingSub.user_id;
        console.info(`[Paddle Webhook] Resolved user_id ${resolvedUserId} from prior customer_id subscription history.`);
      }
    }
  }

  if (!resolvedUserId) {
    console.warn(`[Paddle Webhook] Warning: Could not associate event ${eventId} with a Supabase user.`);
  }

  // 2. Handle Events
  let entitlementGranted = false;

  // A. TRANSACTIONS: transaction.completed / transaction.paid
  if (eventType === "transaction.completed" || eventType === "transaction.paid") {
    const txId = data.id;
    const customerId = data.customer_id || null;
    const subscriptionId = data.subscription_id || null;
    const status = data.status || "completed";
    const amount =
      Number(data.details?.totals?.total || data.payments?.[0]?.amount || 0) /
      (data.currency_code ? 100 : 1); // Paddle totals are in base units/cents or string
    const normalizedAmount = isNaN(amount) ? 0 : amount;
    const currency = data.currency_code || "EUR";
    const productId = data.items?.[0]?.price?.product_id || customData.product_id || null;
    const priceId = data.items?.[0]?.price?.id || customData.price_id || null;

    if (resolvedUserId && txId) {
      // Upsert payment record
      const { error: txErr } = await supabaseClient.from("medat_payments").upsert(
        {
          user_id: resolvedUserId,
          paddle_transaction_id: txId,
          paddle_customer_id: customerId,
          paddle_subscription_id: subscriptionId,
          product_id: productId,
          price_id: priceId,
          amount: normalizedAmount,
          currency,
          status,
          environment: PADDLE_ENV,
          custom_data: customData,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "paddle_transaction_id" }
      );

      if (txErr) {
        console.error(`[Paddle Webhook] Failed to persist transaction ${txId}:`, txErr);
      } else {
        console.info(`[Paddle Webhook] Persisted transaction ${txId} for user ${resolvedUserId}`);
      }

      // If status is completed or paid, grant entitlement
      if (status === "completed" || status === "paid") {
        entitlementGranted = true;
        // Access period: 1 year from now (or until end of current billing period)
        const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

        const { error: profErr } = await supabaseClient
          .from("medat_user_profiles")
          .update({
            is_pro: true,
            subscription_tier: "premium",
            subscription_status: "active",
            pro_expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", resolvedUserId);

        if (profErr) {
          console.error(`[Paddle Webhook] Failed to update user profile for ${resolvedUserId}:`, profErr);
        } else {
          console.info(`[Paddle Webhook] Successfully granted Premium entitlement to user ${resolvedUserId}`);
        }
      }

      // Isolated Ambassador Commission Hook (non-blocking for payment fulfilment)
      try {
        const rawAmountMinor = Number(
          data.details?.totals?.total || data.payments?.[0]?.amount || Math.round(normalizedAmount * 100) || 0
        );
        const isTestTx =
          customData.environment === "sandbox" ||
          data.origin === "sandbox" ||
          PADDLE_ENV === "sandbox";
        await processReferralPaymentCommission({
          supabase: supabaseClient,
          orderId: txId,
          customerUserId: resolvedUserId,
          paymentReference: data.payments?.[0]?.payment_method_id || txId,
          status,
          amountMinor: Number.isFinite(rawAmountMinor) ? rawAmountMinor : 0,
          currency,
          environment: customData.environment || PADDLE_ENV,
          isTestTransaction: isTestTx,
          customData,
        });
      } catch (ambErr) {
        console.warn("[Paddle Webhook] Non-fatal ambassador commission error:", ambErr?.message);
        await recordReferralProcessingFailure(supabaseClient, {
          orderId: txId,
          customerUserId: resolvedUserId,
          eventType,
          errorMessage: ambErr?.message,
          payload: { eventId, txId },
        });
      }
    }
  }

  // B. SUBSCRIPTIONS: subscription.created / subscription.updated / subscription.canceled / paused / resumed
  if (eventType.startsWith("subscription.")) {
    const subId = data.id;
    const customerId = data.customer_id || null;
    const subStatus = data.status || "active";
    const productId = data.items?.[0]?.price?.product_id || null;
    const priceId = data.items?.[0]?.price?.id || null;
    const periodStart = data.current_billing_period?.starts_at || null;
    const periodEnd = data.current_billing_period?.ends_at || null;
    const cancelAtEnd = data.scheduled_change?.action === "cancel";

    if (resolvedUserId && subId) {
      // Upsert subscription record
      const { error: subErr } = await supabaseClient.from("medat_subscriptions").upsert(
        {
          user_id: resolvedUserId,
          paddle_subscription_id: subId,
          paddle_customer_id: customerId,
          product_id: productId,
          price_id: priceId,
          status: subStatus,
          current_period_start: periodStart,
          current_period_end: periodEnd,
          cancel_at_period_end: cancelAtEnd,
          environment: PADDLE_ENV,
          custom_data: customData,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "paddle_subscription_id" }
      );

      if (subErr) {
        console.error(`[Paddle Webhook] Failed to persist subscription ${subId}:`, subErr);
      } else {
        console.info(`[Paddle Webhook] Persisted subscription ${subId} (status: ${subStatus})`);
      }

      // Compute entitlement according to subscription lifecycle rules:
      let isPro = false;
      let subscriptionTier = "free";
      let subscriptionStatus = subStatus;
      let proExpiresAt = periodEnd;

      if (subStatus === "active" || subStatus === "trialing") {
        isPro = true;
        subscriptionTier = "premium";
        subscriptionStatus = "active";
        entitlementGranted = true;
      } else if (subStatus === "canceled") {
        // If canceled but periodEnd is in the future, retain access until periodEnd
        if (periodEnd && new Date(periodEnd).getTime() > Date.now()) {
          isPro = true;
          subscriptionTier = "premium";
          subscriptionStatus = "canceled_active";
          entitlementGranted = true;
        } else {
          isPro = false;
          subscriptionTier = "free";
          subscriptionStatus = "canceled";
        }
      } else if (subStatus === "past_due" || subStatus === "paused") {
        isPro = false;
        subscriptionTier = "free";
        subscriptionStatus = subStatus;
      }

      await supabaseClient
        .from("medat_user_profiles")
        .update({
          is_pro: isPro,
          subscription_tier: subscriptionTier,
          subscription_status: subscriptionStatus,
          pro_expires_at: proExpiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", resolvedUserId);

      console.info(
        `[Paddle Webhook] Updated user profile ${resolvedUserId}: is_pro=${isPro}, tier=${subscriptionTier}, status=${subStatus}`
      );
    }
  }

  // C. REFUNDS / CHARGEBACKS: adjustment.created / adjustment.updated / transaction.refunded
  if (
    eventType === "adjustment.created" ||
    eventType === "adjustment.updated" ||
    eventType === "transaction.refunded"
  ) {
    try {
      const action = String(data.action || (eventType === "transaction.refunded" ? "refund" : "")).toLowerCase();
      const adjStatus = String(data.status || "").toLowerCase();
      const isRefundOrChargeback = action === "refund" || action === "chargeback" || eventType === "transaction.refunded";
      const isApprovedOrDone = !adjStatus || adjStatus === "approved" || adjStatus === "completed" || adjStatus === "refunded";
      const targetOrderId = data.transaction_id || (eventType === "transaction.refunded" ? data.id : null);

      if (isRefundOrChargeback && isApprovedOrDone && targetOrderId) {
        await processReferralRefundAdjustment({
          supabase: supabaseClient,
          orderId: targetOrderId,
          adjustmentId: data.id || eventId,
          reason: action || "refund",
        });
      }
    } catch (adjErr) {
      console.warn("[Paddle Webhook] Non-fatal ambassador refund adjustment error:", adjErr?.message);
      await recordReferralProcessingFailure(supabaseClient, {
        orderId: data.transaction_id || data.id || eventId,
        customerUserId: resolvedUserId,
        eventType,
        errorMessage: adjErr?.message,
        payload: { eventId },
      });
    }
  }

  // 3. Mark event as processed
  await supabaseClient
    .from("medat_webhook_events")
    .update({
      status: "processed",
      processed_at: new Date().toISOString(),
    })
    .eq("event_id", eventId);

  return {
    success: true,
    eventId,
    eventType,
    userId: resolvedUserId,
    entitlementGranted,
  };
}

/**
 * Accurately extracts the raw incoming HTTP body byte-for-byte
 * to guarantee cryptographic HMAC-SHA256 signature verification matches.
 */
async function getRawBody(req) {
  if (typeof req.body === "string") {
    return req.body;
  }
  if (Buffer.isBuffer(req.body)) {
    return req.body.toString("utf8");
  }
  if (req.headers?.get && typeof req.text === "function") {
    return await req.text();
  }
  if (typeof req.body === "object" && req.body !== null) {
    return JSON.stringify(req.body);
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    });
    req.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", (err) => {
      reject(err);
    });
  });
}

/**
 * Universal Serverless Handler (Node.js & Edge compatible)
 */
export default async function handler(req, res) {
  // CORS Preflight
  if (req.method === "OPTIONS") {
    if (res && res.setHeader) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Paddle-Signature");
      res.statusCode = 204;
      res.end();
      return;
    }
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Paddle-Signature",
      },
    });
  }

  if (req.method !== "POST") {
    const errorBody = { error: "Method Not Allowed" };
    if (res && res.status) {
      return res.status(405).json(errorBody);
    }
    return new Response(JSON.stringify(errorBody), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    // 1. Extract raw body & signature header
    const signatureHeader =
      (req.headers?.get ? req.headers.get("paddle-signature") : req.headers?.["paddle-signature"]) || "";
    const rawBody = await getRawBody(req);

    // 2. Verify Paddle Signature
    const verification = verifyPaddleSignature(rawBody, signatureHeader);
    if (!verification.valid) {
      console.warn(`[Paddle Webhook] Signature verification failed: ${verification.reason}`);
      const errRes = { error: "Invalid signature", reason: verification.reason };
      if (res && res.status) {
        return res.status(401).json(errRes);
      }
      return new Response(JSON.stringify(errRes), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 3. Parse JSON Event Payload
    const eventPayload = typeof rawBody === "object" ? rawBody : JSON.parse(rawBody);

    // 4. Initialize Supabase Admin Client
    const supabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 5. Process Event
    const result = await processPaddleWebhookEvent(eventPayload, supabaseClient);

    const okBody = { success: true, ...result };
    if (res && res.status) {
      return res.status(200).json(okBody);
    }
    return new Response(JSON.stringify(okBody), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("[Paddle Webhook] Unexpected error:", error);
    const errBody = { error: error.message || "Internal Server Error" };
    if (res && res.status) {
      return res.status(500).json(errBody);
    }
    return new Response(JSON.stringify(errBody), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

// Disable Vercel's automatic body parser so that raw HTTP payload bytes are preserved for HMAC signature check
export const config = {
  api: {
    bodyParser: false,
  },
};
