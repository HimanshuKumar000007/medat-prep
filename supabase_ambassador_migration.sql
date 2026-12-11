-- ============================================================
-- MedAT Prep — Lightweight Ambassador Referral System Migration
-- Additive migration only. Does not modify existing product tables.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. AmbassadorReferral
CREATE TABLE IF NOT EXISTS public.medat_ambassador_referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_code TEXT UNIQUE NOT NULL,
  private_access_token_hash TEXT UNIQUE NOT NULL,
  commission_rate_minor INTEGER NOT NULL DEFAULT 800 CHECK (commission_rate_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'EUR',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'PENDING_APPROVAL', 'DISABLED')),
  terms_version TEXT NOT NULL DEFAULT '2026-12-v1',
  terms_accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. AmbassadorPayout (created before ReferralCommission for FK reference)
CREATE TABLE IF NOT EXISTS public.medat_ambassador_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambassador_referral_id UUID NOT NULL REFERENCES public.medat_ambassador_referrals(id) ON DELETE CASCADE,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'EUR',
  payment_reference TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. ReferralEvent (CLICK & REGISTRATION)
CREATE TABLE IF NOT EXISTS public.medat_referral_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambassador_referral_id UUID NOT NULL REFERENCES public.medat_ambassador_referrals(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('CLICK', 'REGISTRATION')),
  customer_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  visitor_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. ReferralAttribution (locks a new customer to at most one referral record)
CREATE TABLE IF NOT EXISTS public.medat_referral_attributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambassador_referral_id UUID NOT NULL REFERENCES public.medat_ambassador_referrals(id) ON DELETE CASCADE,
  customer_user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attributed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. ReferralCommission (enforces 1 commission per customer and 1 per order)
CREATE TABLE IF NOT EXISTS public.medat_referral_commissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambassador_referral_id UUID NOT NULL REFERENCES public.medat_ambassador_referrals(id) ON DELETE CASCADE,
  customer_user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id TEXT UNIQUE NOT NULL,
  payment_reference TEXT NOT NULL,
  amount_minor INTEGER NOT NULL DEFAULT 800,
  currency TEXT NOT NULL DEFAULT 'EUR',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'PAID', 'REVERSED')),
  payout_id UUID REFERENCES public.medat_ambassador_payouts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  reversed_at TIMESTAMPTZ
);

-- 6. CommissionAdjustment (auditable refund / chargeback reversals)
CREATE TABLE IF NOT EXISTS public.medat_commission_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commission_id UUID NOT NULL REFERENCES public.medat_referral_commissions(id) ON DELETE CASCADE,
  amount_minor INTEGER NOT NULL,
  reason TEXT NOT NULL,
  external_reference TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. ReferralProcessingFailures (safe retry & reconciliation queue)
CREATE TABLE IF NOT EXISTS public.medat_referral_processing_failures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT UNIQUE NOT NULL,
  customer_user_id UUID,
  event_type TEXT NOT NULL,
  error_message TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_amb_ref_public_code ON public.medat_ambassador_referrals(public_code);
CREATE INDEX IF NOT EXISTS idx_amb_ref_token_hash ON public.medat_ambassador_referrals(private_access_token_hash);
CREATE INDEX IF NOT EXISTS idx_ref_events_ref_id_type ON public.medat_referral_events(ambassador_referral_id, event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ref_events_visitor_dedup ON public.medat_referral_events(ambassador_referral_id, visitor_hash, created_at DESC) WHERE visitor_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ref_attr_customer ON public.medat_referral_attributions(customer_user_id);
CREATE INDEX IF NOT EXISTS idx_ref_comm_ref_id ON public.medat_referral_commissions(ambassador_referral_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ref_comm_status ON public.medat_referral_commissions(status);
CREATE INDEX IF NOT EXISTS idx_comm_adj_comm_id ON public.medat_commission_adjustments(commission_id);
CREATE INDEX IF NOT EXISTS idx_amb_payout_ref_id ON public.medat_ambassador_payouts(ambassador_referral_id, paid_at DESC);

-- Enable RLS on all ambassador tables (strictly service_role access only)
ALTER TABLE public.medat_ambassador_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medat_ambassador_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medat_referral_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medat_referral_attributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medat_referral_commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medat_commission_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medat_referral_processing_failures ENABLE ROW LEVEL SECURITY;

-- Restrict privileges to service_role only (no anon/authenticated client access)
REVOKE ALL ON TABLE public.medat_ambassador_referrals FROM anon, authenticated;
REVOKE ALL ON TABLE public.medat_ambassador_payouts FROM anon, authenticated;
REVOKE ALL ON TABLE public.medat_referral_events FROM anon, authenticated;
REVOKE ALL ON TABLE public.medat_referral_attributions FROM anon, authenticated;
REVOKE ALL ON TABLE public.medat_referral_commissions FROM anon, authenticated;
REVOKE ALL ON TABLE public.medat_commission_adjustments FROM anon, authenticated;
REVOKE ALL ON TABLE public.medat_referral_processing_failures FROM anon, authenticated;

GRANT ALL ON TABLE public.medat_ambassador_referrals TO service_role;
GRANT ALL ON TABLE public.medat_ambassador_payouts TO service_role;
GRANT ALL ON TABLE public.medat_referral_events TO service_role;
GRANT ALL ON TABLE public.medat_referral_attributions TO service_role;
GRANT ALL ON TABLE public.medat_referral_commissions TO service_role;
GRANT ALL ON TABLE public.medat_commission_adjustments TO service_role;
GRANT ALL ON TABLE public.medat_referral_processing_failures TO service_role;
