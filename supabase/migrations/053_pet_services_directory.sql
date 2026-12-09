-- 053_pet_services_directory.sql
-- Dedicated non-location Pet Services directory (Insurance, Pet Taxi/Relocation, Home Sitter, Mobile Grooming/Training, etc.)
-- Also removes non-location categories (寵物保險, 寵物交通) from physical map guide_categories.

-- 1. Remove non-location categories from map guide_categories (idempotent)
DELETE FROM public.guide_subcategories
WHERE category_id IN (
  SELECT id FROM public.guide_categories WHERE name IN ('寵物保險', '寵物交通')
);

DELETE FROM public.guide_categories
WHERE name IN ('寵物保險', '寵物交通');

-- 2. Create pet_services table
CREATE TABLE IF NOT EXISTS public.pet_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (
    category IN ('insurance', 'transport', 'sitting', 'mobile_care', 'relocation', 'other')
  ),
  name text NOT NULL,
  tagline text,
  description text,
  service_areas text[] NOT NULL DEFAULT ARRAY['全港適用'],
  highlights text[] NOT NULL DEFAULT ARRAY[]::text[],
  price_note text,
  phone text,
  whatsapp text,
  website_url text,
  image_url text,
  is_featured boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pet_services_active_category
  ON public.pet_services (is_active, category, is_featured DESC, sort_order ASC, created_at DESC);

ALTER TABLE public.pet_services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read active pet_services" ON public.pet_services;
CREATE POLICY "Public can read active pet_services"
  ON public.pet_services
  FOR SELECT
  USING (is_active = true);

DROP POLICY IF EXISTS "Admins can manage pet_services" ON public.pet_services;
CREATE POLICY "Admins can manage pet_services"
  ON public.pet_services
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
