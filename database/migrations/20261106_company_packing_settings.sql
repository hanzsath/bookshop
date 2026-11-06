-- Add company-specific packing charge configuration.
-- Existing companies start with packing disabled and a zero default.
-- Existing sales records are not modified.

BEGIN;

ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS packing_charge_enabled BOOLEAN
        NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS packing_charge NUMERIC(12,2)
        NOT NULL DEFAULT 0.00;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'companies_packing_charge_nonnegative'
          AND conrelid = 'public.companies'::regclass
    ) THEN
        ALTER TABLE public.companies
            ADD CONSTRAINT companies_packing_charge_nonnegative
            CHECK (packing_charge >= 0);
    END IF;
END
$$;

COMMIT;
