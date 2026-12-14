-- 055_adoption_agency_tools.sql
-- Adoption & Foster applications + Post-adoption follow-up reminders (Agency controls all approvals)

CREATE TABLE IF NOT EXISTS public.adoption_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  adoption_id uuid REFERENCES public.pet_adoptions(id) ON DELETE CASCADE,
  agency_user_id uuid,
  applicant_user_id uuid,
  application_type text NOT NULL DEFAULT 'adopt' CHECK (application_type IN ('adopt', 'foster')),
  real_name text NOT NULL,
  phone text NOT NULL,
  email text,
  address text NOT NULL,
  housing_type text,
  pet_experience text NOT NULL,
  foster_duration text,
  message text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'approved', 'rejected')),
  agency_note text,
  adopted_at date,
  followup_date date,
  followup_done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adoption_apps_adoption_id ON public.adoption_applications (adoption_id);
CREATE INDEX IF NOT EXISTS idx_adoption_apps_agency_user ON public.adoption_applications (agency_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_adoption_apps_followup ON public.adoption_applications (followup_date) WHERE followup_done = false;

-- Strict RLS: applicants' real names, addresses, and phones are NEVER publicly readable
ALTER TABLE public.adoption_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No public read on adoption_applications" ON public.adoption_applications;
CREATE POLICY "No public read on adoption_applications"
  ON public.adoption_applications
  FOR SELECT
  USING (auth.uid() = agency_user_id OR auth.uid() = applicant_user_id);
