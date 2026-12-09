-- 054_guide_submissions_and_corrections.sql
-- Unified table for:
-- 1) Member data corrections (closed, moved, wrong hours, temporary closure, etc.)
-- 2) Member new place recommendations
-- 3) Merchant applications to add brand-new unlisted businesses

CREATE TABLE IF NOT EXISTS public.guide_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_type text NOT NULL CHECK (
    submission_type IN ('correction', 'new_place', 'merchant_new_place')
  ),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'resolved', 'rejected')
  ),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  place_id uuid REFERENCES public.guide_places(id) ON DELETE SET NULL,
  place_name text NOT NULL,
  category_id uuid REFERENCES public.guide_categories(id) ON DELETE SET NULL,
  category_name text,
  district text,
  address text,
  opening_hours text,
  phone text,
  website_url text,
  issue_type text,
  details text NOT NULL,
  contact_name text,
  contact_phone text,
  contact_email text,
  admin_note text,
  created_place_id uuid REFERENCES public.guide_places(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_guide_submissions_status_created
  ON public.guide_submissions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_guide_submissions_type
  ON public.guide_submissions (submission_type, created_at DESC);

ALTER TABLE public.guide_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own guide_submissions" ON public.guide_submissions;
CREATE POLICY "Users can view own guide_submissions"
  ON public.guide_submissions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Anyone can insert guide_submissions" ON public.guide_submissions;
CREATE POLICY "Anyone can insert guide_submissions"
  ON public.guide_submissions
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (status = 'pending');

DROP POLICY IF EXISTS "Admins can manage guide_submissions" ON public.guide_submissions;
CREATE POLICY "Admins can manage guide_submissions"
  ON public.guide_submissions
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.admin_users au
      WHERE au.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.admin_users au
      WHERE au.user_id = auth.uid()
    )
  );
