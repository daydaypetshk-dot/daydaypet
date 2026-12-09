-- 052_pet_photography_category.sql
-- Idempotently seed the Pet Photography guide category and subcategories

INSERT INTO public.guide_categories (name, icon, sort_order)
SELECT '寵物攝影', '📸', 95
WHERE NOT EXISTS (
  SELECT 1 FROM public.guide_categories WHERE name = '寵物攝影'
);

WITH photo_cat AS (
  SELECT id FROM public.guide_categories WHERE name = '寵物攝影' LIMIT 1
)
INSERT INTO public.guide_subcategories (category_id, name, sort_order)
SELECT photo_cat.id, sub.name, sub.sort_order
FROM photo_cat
CROSS JOIN (
  VALUES
    ('寵物影樓拍攝', 10),
    ('戶外及上門拍攝', 20),
    ('家庭及婚紗寵物攝影', 30),
    ('證件相及紀念相冊', 40)
) AS sub(name, sort_order)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.guide_subcategories gs
  WHERE gs.category_id = photo_cat.id
    AND gs.name = sub.name
);
