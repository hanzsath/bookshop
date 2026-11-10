-- Per-user UI preferences.
-- Review and back up the production database before applying.

CREATE TABLE public.user_preferences (
  user_id UUID PRIMARY KEY
    REFERENCES public.users(id)
    ON DELETE CASCADE,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
