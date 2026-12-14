-- 057_pet_articles.sql
-- Pet Knowledge Articles ("寵物小知識"專欄)

CREATE TABLE IF NOT EXISTS public.pet_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  category text NOT NULL DEFAULT '養寵貼士',
  summary text,
  content text NOT NULL,
  cover_image_url text,
  author_name text NOT NULL DEFAULT '日日寵編輯部',
  is_published boolean NOT NULL DEFAULT true,
  published_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pet_articles_published ON public.pet_articles (is_published, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_pet_articles_category ON public.pet_articles (category);

ALTER TABLE public.pet_articles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published pet_articles" ON public.pet_articles;
CREATE POLICY "Public can read published pet_articles"
  ON public.pet_articles
  FOR SELECT
  USING (is_published = true);
