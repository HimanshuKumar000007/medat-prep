/**
 * src/lib/ambassador.ts
 *
 * Isolated client module for the MedAT Prep Ambassador Referral System.
 * - Never stores the private access ID in browser storage.
 * - Respects existing consent management (medat_analytics_consent).
 * - Never blocks student registration, login, or checkout.
 */

const REF_STORAGE_KEY = "medat_ref_attribution";
const REF_COOKIE_NAME = "medat_ref";
const SELF_CODE_SESSION_KEY = "medat_amb_self_code";
const ATTRIBUTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface AmbassadorReferralSummary {
  id: string;
  publicCode: string;
  publicUrl: string;
  privateAccessId?: string;
  commissionRateMinor: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface AmbassadorKpis {
  clicks: number;
  registrations: number;
  successfulPurchases: number;
  totalEarnedMinor: number;
  unpaidMinor: number;
  paidMinor: number;
  conversionRate: number;
}

export interface AmbassadorHistoryItem {
  referenceId: string;
  date: string;
  status: string;
  statusCode: string;
  amountMinor: number;
}

export interface AmbassadorActivityPoint {
  date: string;
  clicks: number;
  purchases: number;
}

export interface AmbassadorStatsPayload {
  referral: AmbassadorReferralSummary;
  kpis: AmbassadorKpis;
  history: AmbassadorHistoryItem[];
  activity: AmbassadorActivityPoint[];
}

export function isAmbassadorFrontendEnabled(): boolean {
  const env = (import.meta as unknown as { env?: Record<string, string> }).env || {};
  return env.VITE_AMBASSADOR_ENABLED === "true";
}

export function isInviteRequired(): boolean {
  const env = (import.meta as unknown as { env?: Record<string, string> }).env || {};
  return env.VITE_AMBASSADOR_INVITE_REQUIRED === "true";
}

export function formatEurMinor(minor: number): string {
  const euros = (Number(minor) || 0) / 100;
  return new Intl.NumberFormat("de-AT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(euros);
}

export function formatGermanDate(iso: string): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "–";
  return new Intl.DateTimeFormat("de-AT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

function hasTrackingConsent(): boolean {
  try {
    return localStorage.getItem("medat_analytics_consent") !== "denied";
  } catch {
    return false;
  }
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function getCookieValue(name: string): string | null {
  try {
    const parts = document.cookie.split(";");
    for (const p of parts) {
      const idx = p.indexOf("=");
      if (idx === -1) continue;
      if (p.slice(0, idx).trim() === name) {
        return decodeURIComponent(p.slice(idx + 1).trim());
      }
    }
  } catch {
    // Ignore cookie access errors
  }
  return null;
}

export function getStoredReferralCode(): string | null {
  if (!hasTrackingConsent()) return null;
  try {
    const raw = localStorage.getItem(REF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.code && parsed?.expiresAt && Date.now() < Number(parsed.expiresAt)) {
        return String(parsed.code);
      }
      localStorage.removeItem(REF_STORAGE_KEY);
    }
  } catch {
    // Fallback to cookie
  }
  const cookieCode = getCookieValue(REF_COOKIE_NAME);
  return cookieCode ? normalizeCode(cookieCode) : null;
}

export function isSelfReferralCode(code: string | null): boolean {
  if (!code) return false;
  try {
    return sessionStorage.getItem(SELF_CODE_SESSION_KEY) === normalizeCode(code);
  } catch {
    return false;
  }
}

export function markSelfCreatedCode(code: string): void {
  try {
    sessionStorage.setItem(SELF_CODE_SESSION_KEY, normalizeCode(code));
  } catch {
    // Ignore
  }
}

/**
 * Captures ?ref=CODE on landing, validates server-side, records click (once per session),
 * and stores 30-day consent-aware first-party attribution.
 */
export async function captureReferralFromUrl(): Promise<void> {
  if (typeof window === "undefined") return;
  if (!hasTrackingConsent()) return;

  const params = new URLSearchParams(window.location.search);
  const rawRef = params.get("ref");
  if (!rawRef) return;

  const code = normalizeCode(rawRef);
  if (!code || code.length < 4 || code.length > 16) return;

  // Deduplicate click tracking within the same browser session for the same code
  const clickDedupeKey = `medat_ref_clicked_${code}`;
  let alreadyClickedThisSession = false;
  try {
    alreadyClickedThisSession = sessionStorage.getItem(clickDedupeKey) === "1";
  } catch {
    // Ignore
  }

  try {
    if (!alreadyClickedThisSession) {
      const res = await fetch("/api/ambassador/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "click", code }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.valid) return;
      try {
        sessionStorage.setItem(clickDedupeKey, "1");
      } catch {}
    }

    // Store first-party attribution for 30 days (do not overwrite existing valid attribution)
    if (!getStoredReferralCode()) {
      const expiresAt = Date.now() + ATTRIBUTION_WINDOW_MS;
      try {
        localStorage.setItem(
          REF_STORAGE_KEY,
          JSON.stringify({ code, capturedAt: Date.now(), expiresAt })
        );
      } catch {}
      const maxAge = Math.floor(ATTRIBUTION_WINDOW_MS / 1000);
      const secure = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${REF_COOKIE_NAME}=${encodeURIComponent(code)}; Max-Age=${maxAge}; SameSite=Lax; Path=/${secure}`;
    }
  } catch {
    // Never disrupt ordinary website usage
  }
}

/**
 * Associates a newly registered customer with the stored referral code.
 * Non-blocking; never throws or disrupts registration.
 */
export async function attributeReferralOnRegistration(customerUserId: string): Promise<void> {
  if (!customerUserId || !hasTrackingConsent()) return;
  const code = getStoredReferralCode();
  if (!code || isSelfReferralCode(code)) return;

  try {
    await fetch("/api/ambassador/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "registration",
        code,
        customerUserId,
      }),
    });
  } catch {
    // Non-fatal
  }
}

export async function generateAmbassadorLink(params: {
  termsAccepted: boolean;
  inviteCode?: string;
  idempotencyKey: string;
}): Promise<AmbassadorReferralSummary> {
  const res = await fetch("/api/ambassador/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.referral) {
    throw new Error(data?.error || "Empfehlungslink konnte nicht erstellt werden.");
  }
  markSelfCreatedCode(data.referral.publicCode);
  return data.referral;
}

export async function lookupAmbassadorStats(
  privateAccessId: string
): Promise<AmbassadorStatsPayload> {
  const res = await fetch("/api/ambassador/lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ privateAccessId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.kpis) {
    throw new Error(data?.error || "Die eingegebene private Zugangs-ID ist ungültig.");
  }
  return {
    referral: data.referral,
    kpis: data.kpis,
    history: data.history || [],
    activity: data.activity || [],
  };
}

export async function fetchActiveAmbassadorStats(): Promise<AmbassadorStatsPayload | null> {
  try {
    const res = await fetch("/api/ambassador/stats", {
      method: "GET",
      credentials: "include",
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.kpis) return null;
    return {
      referral: data.referral,
      kpis: data.kpis,
      history: data.history || [],
      activity: data.activity || [],
    };
  } catch {
    return null;
  }
}

export async function logoutAmbassadorStats(): Promise<void> {
  try {
    await fetch("/api/ambassador/logout", {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // Ignore
  }
}
