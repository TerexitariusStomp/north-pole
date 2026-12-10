ALTER TABLE leftover_posts
  DROP CONSTRAINT IF EXISTS leftover_posts_allergen_info_status_check;
ALTER TABLE leftover_posts
  DROP COLUMN IF EXISTS allergen_info_status;
