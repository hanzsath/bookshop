-- Extend monthly salary entries with attendance-based rates and bonus.
-- Existing salary records are preserved.
-- Total amount is calculated by PostgreSQL.

BEGIN;

-- Drop the generated column first because it depends on the old columns.
ALTER TABLE public.salary_entries
    DROP COLUMN amount;

ALTER TABLE public.salary_entries
    DROP COLUMN days_worked,
    DROP COLUMN daily_rate;

-- Add the new salary calculation fields.
ALTER TABLE public.salary_entries
    ADD COLUMN full_days SMALLINT NOT NULL DEFAULT 0
        CHECK (full_days BETWEEN 0 AND 31),

    ADD COLUMN half_days SMALLINT NOT NULL DEFAULT 0
        CHECK (half_days BETWEEN 0 AND 31),

    ADD COLUMN full_day_rate NUMERIC(12, 2) NOT NULL DEFAULT 0
        CHECK (full_day_rate >= 0),

    ADD COLUMN half_day_rate NUMERIC(12, 2) NOT NULL DEFAULT 0
        CHECK (half_day_rate >= 0),

    ADD COLUMN bonus NUMERIC(12, 2) NOT NULL DEFAULT 0
        CHECK (bonus >= 0),

    ADD COLUMN amount NUMERIC(12, 2)
        GENERATED ALWAYS AS (
            (full_days * full_day_rate)
            + (half_days * half_day_rate)
            + bonus
        ) STORED,

    ADD CONSTRAINT chk_salary_attendance_days
        CHECK (full_days + half_days <= 31);

COMMIT;
