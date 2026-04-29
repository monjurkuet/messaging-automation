ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS last_meta_pricing_category text;

-- Backfill from the legacy column where available.
UPDATE conversations
SET last_meta_pricing_category = COALESCE(last_meta_pricing_category, last_meta_conversation_category)
WHERE last_meta_pricing_category IS NULL
  AND last_meta_conversation_category IS NOT NULL;
