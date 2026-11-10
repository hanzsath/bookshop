-- Apply manually after reviewing and backing up the production database.
-- Existing items remain NULL and use the frontend shared default colour.
ALTER TABLE public.items
ADD COLUMN color_code VARCHAR(7);
