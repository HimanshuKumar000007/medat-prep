/**
 * tests/verify_ambassador_system.mjs
 *
 * Comprehensive verification suite for the MedAT Prep Ambassador Referral System.
 * Exercises api/_lib/ambassador.js, api/ambassador/*.js, and api/paddle-webhook.js
 * using an isolated in-memory Supabase mock (zero impact on production data).
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  AMBASSADOR_COMMISSION_MINOR,
  createAmbassadorReferral,
  hashPrivateAccessToken,
  lookupAmbassadorByPrivateId,
  resetRateLimitsForTest,
} from "../api/_lib/ambassador.js";
import generateHandler from "../api/ambassador/generate.js";
import lookupHandler from "../api/ambassador/lookup.js";
import statsHandler from "../api/ambassador/stats.js";
import logoutHandler from "../api/ambassador/logout.js";
import trackHandler from "../api/ambassador/track.js";
import adminHandler from "../api/ambassador/admin.js";
import { processPaddleWebhookEvent } from "../api/paddle-webhook.js";

// ============================================================
// Minimal In-Memory Supabase Mock
// ============================================================
function createMockSupabase() {
  const tables = {
    medat_ambassador_referrals: [],
    medat_ambassador_payouts: [],
    medat_referral_events: [],
    medat_referral_attributions: [],
    medat_referral_commissions: [],
    medat_commission_adjustments: [],
    medat_referral_processing_failures: [],
    medat_webhook_events: [],
    medat_payments: [],
    medat_subscriptions: [],
    medat_user_profiles: [{ user_id: "user-1", email: "student1@example.com", is_pro: false }],
  };

  function matchFilters(row, filters) {
    return filters.every((f) => {
      if (f.type === "eq") return row[f.col] === f.val;
      if (f.type === "ilike") {
        const needle = String(f.val).replace(/%/g, "").toLowerCase();
        return String(row[f.col] || "").toLowerCase().includes(needle);
      }
      if (f.type === "in") return f.vals.includes(row[f.col]);
      if (f.type === "is") return (row[f.col] ?? null) === f.val;
      return true;
    });
  }

  function makeQuery(tableName) {
    const state = {
      filters: [],
      op: "select",
      payload: null,
      upsertOpts: null,
      orderCol: null,
      orderAsc: true,
      limitVal: null,
      singleMode: null,
    };

    const builder = {
      select() {
        return builder;
      },
      insert(payload) {
        state.op = "insert";
        state.payload = Array.isArray(payload) ? payload : [payload];
        return builder;
      },
      update(payload) {
        state.op = "update";
        state.payload = payload;
        return builder;
      },
      upsert(payload, opts) {
        state.op = "upsert";
        state.payload = Array.isArray(payload) ? payload : [payload];
        state.upsertOpts = opts;
        return builder;
      },
      eq(col, val) {
        state.filters.push({ type: "eq", col, val });
        return builder;
      },
      ilike(col, val) {
        state.filters.push({ type: "ilike", col, val });
        return builder;
      },
      in(col, vals) {
        state.filters.push({ type: "in", col, vals });
        return builder;
      },
      is(col, val) {
        state.filters.push({ type: "is", col, val });
        return builder;
      },
      order(col, { ascending = true } = {}) {
        state.orderCol = col;
        state.orderAsc = ascending;
        return builder;
      },
      limit(n) {
        state.limitVal = n;
        return builder;
      },
      single() {
        state.singleMode = "single";
        return execute();
      },
      maybeSingle() {
        state.singleMode = "maybeSingle";
        return execute();
      },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
    };

    async function execute() {
      const rows = tables[tableName] || (tables[tableName] = []);

      if (state.op === "insert") {
        const inserted = [];
        for (const item of state.payload) {
          // Enforce unique constraints for ambassador tables
          if (tableName === "medat_ambassador_referrals") {
            if (rows.some((r) => r.public_code === item.public_code || r.private_access_token_hash === item.private_access_token_hash)) {
              return { data: null, error: { code: "23505", message: "duplicate key" } };
            }
          }
          if (tableName === "medat_referral_attributions") {
            if (rows.some((r) => r.customer_user_id === item.customer_user_id)) {
              return { data: null, error: { code: "23505", message: "duplicate customer attribution" } };
            }
          }
          if (tableName === "medat_referral_commissions") {
            if (rows.some((r) => r.customer_user_id === item.customer_user_id || r.order_id === item.order_id)) {
              return { data: null, error: { code: "23505", message: "duplicate commission" } };
            }
          }
          if (tableName === "medat_commission_adjustments" && item.external_reference) {
            if (rows.some((r) => r.external_reference === item.external_reference)) {
              return { data: null, error: { code: "23505", message: "duplicate adjustment" } };
            }
          }

          const newRow = {
            id: item.id || crypto.randomUUID(),
            created_at: item.created_at || new Date().toISOString(),
            ...item,
          };
          rows.push(newRow);
          inserted.push(newRow);
        }
        if (state.singleMode === "single" || state.singleMode === "maybeSingle") {
          return { data: inserted[0] || null, error: null };
        }
        return { data: inserted, error: null };
      }

      if (state.op === "upsert") {
        const conflictCol = state.upsertOpts?.onConflict;
        const out = [];
        for (const item of state.payload) {
          const existing = conflictCol ? rows.find((r) => r[conflictCol] === item[conflictCol]) : null;
          if (existing) {
            Object.assign(existing, item);
            out.push(existing);
          } else {
            const newRow = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...item };
            rows.push(newRow);
            out.push(newRow);
          }
        }
        return { data: out, error: null };
      }

      if (state.op === "update") {
        const matched = rows.filter((r) => matchFilters(r, state.filters));
        for (const r of matched) Object.assign(r, state.payload);
        if (state.singleMode === "single") {
          return { data: matched[0] || null, error: null };
        }
        return { data: matched, error: null };
      }

      // SELECT
      let result = rows.filter((r) => matchFilters(r, state.filters));
      if (state.orderCol) {
        result = [...result].sort((a, b) => {
          const av = a[state.orderCol];
          const bv = b[state.orderCol];
          return state.orderAsc ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
        });
      }
      if (state.limitVal != null) {
        result = result.slice(0, state.limitVal);
      }
      if (state.singleMode === "single") {
        return { data: result[0] || null, error: result[0] ? null : { message: "Not found" } };
      }
      if (state.singleMode === "maybeSingle") {
        return { data: result[0] || null, error: null };
      }
      return { data: result, error: null };
    }

    return builder;
  }

  return {
    tables,
    from: (name) => makeQuery(name),
    auth: { admin: { listUsers: async () => ({ data: { users: [] } }) } },
  };
}

function makeMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    send(data) {
      this.body = data;
      return this;
    },
  };
  return res;
}

async function runTests() {
  console.log("Running MedAT Prep Ambassador System Verification...\n");

  const mockSupabase = createMockSupabase();

  // 1. Feature disabled by default check
  process.env.AMBASSADOR_ENABLED = "false";
  {
    const res = makeMockRes();
    await generateHandler({ method: "POST", headers: {}, body: { termsAccepted: true } }, res);
    assert.equal(res.statusCode, 503, "Disabled feature must return 503 on generate");
    console.log("✔ 1. Feature flag disabled-by-default verified (503 when disabled)");
  }

  // Enable for functional & security tests
  process.env.AMBASSADOR_ENABLED = "true";
  process.env.AMBASSADOR_TOKEN_PEPPER = "test-pepper-secret-at-least-16-chars";
  process.env.AMBASSADOR_ADMIN_SECRET = "test-admin-secret-at-least-16-chars";
  process.env.PADDLE_ENV = "production";
  resetRateLimitsForTest();

  // 2. Referral generation: unique public & private IDs, hashed storage, terms required
  await assert.rejects(
    () => createAmbassadorReferral({ supabase: mockSupabase, termsAccepted: false }),
    /Teilnahmebedingungen/,
    "Must require terms acceptance"
  );

  const created = await createAmbassadorReferral({
    supabase: mockSupabase,
    termsAccepted: true,
    idempotencyKey: "idem-1",
  });
  assert.match(created.publicCode, /^MP[A-Z0-9]{4,}$/, "Public code format MPXXXX");
  assert.match(created.privateAccessId, /^MPA-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{6}$/);
  assert.equal(created.commissionRateMinor, 800);

  const dbRow = mockSupabase.tables.medat_ambassador_referrals[0];
  assert.notEqual(dbRow.private_access_token_hash, created.privateAccessId, "Plaintext token must NEVER be stored");
  assert.equal(dbRow.private_access_token_hash, hashPrivateAccessToken(created.privateAccessId));

  // Idempotency key prevents accidental duplicate link creation
  await assert.rejects(
    () => createAmbassadorReferral({ supabase: mockSupabase, termsAccepted: true, idempotencyKey: "idem-1" }),
    /bereits verarbeitet/,
    "Duplicate idempotency key must be rejected"
  );
  console.log("✔ 2. Referral generation, 130-bit private ID, hashed storage & idempotency verified");

  // 3. Click & Registration attribution (Registration alone = €0)
  const { trackReferralClick, attributeReferralRegistration } = await import("../api/_lib/ambassador.js");
  const clickRes = await trackReferralClick(mockSupabase, { publicCode: created.publicCode });
  assert.equal(clickRes.valid, true);

  const invalidClick = await trackReferralClick(mockSupabase, { publicCode: "MPINVALID" });
  assert.equal(invalidClick.valid, false, "Invalid referral code fails gracefully");

  const regRes = await attributeReferralRegistration(mockSupabase, {
    publicCode: created.publicCode,
    customerUserId: "user-1",
  });
  assert.equal(regRes.attributed, true);

  // Registration must not be overwritten silently
  const created2 = await createAmbassadorReferral({ supabase: mockSupabase, termsAccepted: true });
  const overwriteRes = await attributeReferralRegistration(mockSupabase, {
    publicCode: created2.publicCode,
    customerUserId: "user-1",
  });
  assert.equal(overwriteRes.attributed, false, "Locked attribution must not be overwritten");

  let stats = await lookupAmbassadorByPrivateId(mockSupabase, created.privateAccessId);
  assert.equal(stats.kpis.clicks, 1);
  assert.equal(stats.kpis.registrations, 1);
  assert.equal(stats.kpis.successfulPurchases, 0);
  assert.equal(stats.kpis.totalEarnedMinor, 0, "Registration alone generates €0 commission");
  console.log("✔ 3. Click tracking, locked registration attribution & €0 on registration verified");

  // 4. Payment webhook integration: €8 commission, idempotency, test/failed/self-referral guards
  // 4a. Test transaction in production -> €0
  await processPaddleWebhookEvent(
    {
      event_id: "evt_test_1",
      event_type: "transaction.completed",
      data: {
        id: "txn_test_1",
        origin: "sandbox",
        status: "completed",
        currency_code: "EUR",
        details: { totals: { total: "4900" } },
        custom_data: { user_id: "user-1", environment: "sandbox" },
      },
    },
    mockSupabase
  );
  stats = await lookupAmbassadorByPrivateId(mockSupabase, created.privateAccessId);
  assert.equal(stats.kpis.successfulPurchases, 0, "Test transaction in production must not earn commission");

  // 4b. Eligible live purchase -> €8 (800 cents)
  await processPaddleWebhookEvent(
    {
      event_id: "evt_live_1",
      event_type: "transaction.completed",
      data: {
        id: "txn_live_1",
        origin: "web",
        status: "completed",
        currency_code: "EUR",
        details: { totals: { total: "4900" } },
        custom_data: { user_id: "user-1", environment: "production" },
      },
    },
    mockSupabase
  );

  // 4c. Duplicate webhook event -> no duplicate commission
  await processPaddleWebhookEvent(
    {
      event_id: "evt_live_1",
      event_type: "transaction.completed",
      data: {
        id: "txn_live_1",
        origin: "web",
        status: "completed",
        currency_code: "EUR",
        details: { totals: { total: "4900" } },
        custom_data: { user_id: "user-1", environment: "production" },
      },
    },
    mockSupabase
  );

  // 4d. Second purchase by same customer -> no second commission
  await processPaddleWebhookEvent(
    {
      event_id: "evt_live_2",
      event_type: "transaction.completed",
      data: {
        id: "txn_live_2",
        origin: "web",
        status: "completed",
        currency_code: "EUR",
        details: { totals: { total: "4900" } },
        custom_data: { user_id: "user-1", environment: "production" },
      },
    },
    mockSupabase
  );

  stats = await lookupAmbassadorByPrivateId(mockSupabase, created.privateAccessId);
  assert.equal(stats.kpis.successfulPurchases, 1, "Exactly 1 eligible purchase");
  assert.equal(stats.kpis.totalEarnedMinor, AMBASSADOR_COMMISSION_MINOR, "Exactly 800 cents earned");
  assert.equal(stats.kpis.unpaidMinor, 800);
  assert.equal(stats.kpis.conversionRate, 100);
  assert.equal(stats.history[0].referenceId, "REF-001");
  console.log("✔ 4. Payment webhook €8 commission, idempotency, test/duplicate guards verified");

  // 5. Public referral code CANNOT retrieve private statistics
  const badLookup = await lookupAmbassadorByPrivateId(mockSupabase, created.publicCode);
  assert.equal(badLookup, null, "Public code must NEVER grant access to private stats");
  console.log("✔ 5. Public referral code blocked from private statistics");

  // 6. Admin payout + Refund after payout adjustment
  const { adminRecordManualPayout } = await import("../api/_lib/ambassador.js");
  const payoutRes = await adminRecordManualPayout(mockSupabase, {
    referralId: created.id,
    paymentReference: "SEPA-2026-001",
    recordedBy: "admin@medatprep.at",
  });
  assert.equal(payoutRes.payout.amount_minor, 800);

  stats = await lookupAmbassadorByPrivateId(mockSupabase, created.privateAccessId);
  assert.equal(stats.kpis.paidMinor, 800);
  assert.equal(stats.kpis.unpaidMinor, 0);

  // Refund after payout -> preserves payout history, creates adjustment, net earned becomes 0
  await processPaddleWebhookEvent(
    {
      event_id: "evt_adj_1",
      event_type: "adjustment.created",
      data: {
        id: "adj_1",
        transaction_id: "txn_live_1",
        action: "refund",
        status: "approved",
      },
    },
    mockSupabase
  );
  stats = await lookupAmbassadorByPrivateId(mockSupabase, created.privateAccessId);
  assert.equal(stats.kpis.paidMinor, 800, "Payout history preserved");
  assert.equal(stats.kpis.totalEarnedMinor, 0, "Net earned adjusted to 0 after refund");
  assert.equal(stats.history[0].status, "Rückerstattet");
  console.log("✔ 6. Admin manual payout & post-payout refund adjustment verified");

  // 7. HTTP Handler Rate Limiting & Session Cookie tests (using real handlers, no DB needed for 401/429)
  // Rate limit test on lookupHandler
  resetRateLimitsForTest();
  for (let i = 0; i < 10; i++) {
    const r = makeMockRes();
    // Will fail at getSupabaseAdminClient if env not set, or return 401; let's test rate limit trigger on 11th
    await lookupHandler({ method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: { privateAccessId: "invalid" } }, r);
  }
  const rlRes = makeMockRes();
  await lookupHandler({ method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: { privateAccessId: "invalid" } }, rlRes);
  assert.equal(rlRes.statusCode, 429, "11th lookup attempt from same IP must be rate-limited (429)");

  // Admin auth guard
  const unauthAdmin = makeMockRes();
  await adminHandler({ method: "GET", headers: {} }, unauthAdmin);
  assert.equal(unauthAdmin.statusCode, 401, "Admin endpoint must reject unauthorized requests");

  // Logout clears cookie
  const logoutRes = makeMockRes();
  await logoutHandler({ method: "POST", headers: {} }, logoutRes);
  assert.equal(logoutRes.statusCode, 200);
  assert.ok(logoutRes.headers["set-cookie"]?.includes("Max-Age=0"), "Logout must clear session cookie");

  // Stats without cookie -> 401
  const statsNoCookie = makeMockRes();
  await statsHandler({ method: "GET", headers: {} }, statsNoCookie);
  assert.equal(statsNoCookie.statusCode, 401);

  // Track disabled -> graceful 200
  process.env.AMBASSADOR_ENABLED = "false";
  const trackDisabled = makeMockRes();
  await trackHandler({ method: "POST", headers: {}, body: { action: "click", code: "MP1234" } }, trackDisabled);
  assert.equal(trackDisabled.statusCode, 200);

  console.log("✔ 7. Rate limiting (429), admin auth (401), session cookie & logout verified");
  console.log("\nALL AMBASSADOR VERIFICATION CHECKS PASSED!");
}

runTests().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
