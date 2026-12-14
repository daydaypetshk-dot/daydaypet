-- 056_merchant_coupons.sql
-- Merchant Coupons & Redemption Tracking (Free merchants can issue; Pro/Featured promoted at top)

CREATE TABLE IF NOT EXISTS public.merchant_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id uuid NOT NULL REFERENCES public.guide_places(id) ON DELETE CASCADE,
  merchant_user_id uuid,
  title text NOT NULL,
  discount_label text NOT NULL,
  description text,
  terms text,
  total_quota integer,
  claimed_count integer NOT NULL DEFAULT 0,
  redeemed_count integer NOT NULL DEFAULT 0,
  expires_at date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.coupon_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.merchant_coupons(id) ON DELETE CASCADE,
  place_id uuid NOT NULL REFERENCES public.guide_places(id) ON DELETE CASCADE,
  user_id uuid,
  claimant_name text,
  claimant_phone text,
  claim_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'redeemed', 'cancelled')),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz,
  redeemed_by uuid
);

CREATE INDEX IF NOT EXISTS idx_merchant_coupons_place ON public.merchant_coupons (place_id, is_active);
CREATE INDEX IF NOT EXISTS idx_coupon_claims_coupon ON public.coupon_claims (coupon_id, claimed_at DESC);
CREATE INDEX IF NOT EXISTS idx_coupon_claims_code ON public.coupon_claims (claim_code);

ALTER TABLE public.merchant_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active merchant_coupons" ON public.merchant_coupons;
CREATE POLICY "Public can view active merchant_coupons"
  ON public.merchant_coupons
  FOR SELECT
  USING (is_active = true);

DROP POLICY IF EXISTS "No public read on coupon_claims" ON public.coupon_claims;
CREATE POLICY "No public read on coupon_claims"
  ON public.coupon_claims
  FOR SELECT
  USING (auth.uid() = user_id);
