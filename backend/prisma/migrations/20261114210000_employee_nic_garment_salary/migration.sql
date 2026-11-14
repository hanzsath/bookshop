BEGIN;

ALTER TABLE employees
    ADD COLUMN nic VARCHAR(12);

CREATE UNIQUE INDEX employees_nic_key ON employees(nic);

ALTER TABLE salary_entries
    ADD COLUMN garment_days SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN garment_day_rate NUMERIC(12, 2) NOT NULL DEFAULT 0;

ALTER TABLE salary_entries DROP COLUMN amount;
ALTER TABLE salary_entries
    ADD COLUMN amount NUMERIC(12, 2)
    GENERATED ALWAYS AS (
        (full_days::numeric * full_day_rate)
        + (half_days::numeric * half_day_rate)
        + (garment_days::numeric * garment_day_rate)
        + bonus
    ) STORED;

DO $$
DECLARE
    check_constraint RECORD;
BEGIN
    FOR check_constraint IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'employee_attendance'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%FULL_DAY%'
          AND pg_get_constraintdef(c.oid) ILIKE '%HALF_DAY%'
    LOOP
        EXECUTE format(
            'ALTER TABLE employee_attendance DROP CONSTRAINT %I',
            check_constraint.conname
        );
    END LOOP;
END $$;

ALTER TABLE employee_attendance
    ADD CONSTRAINT employee_attendance_status_check
    CHECK (status IN ('FULL_DAY', 'HALF_DAY', 'GARMENT_DAY', 'ABSENT'));

DO $$
DECLARE
    check_constraint RECORD;
BEGIN
    FOR check_constraint IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'salary_entries'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%full_days%'
          AND pg_get_constraintdef(c.oid) ILIKE '%half_days%'
    LOOP
        EXECUTE format(
            'ALTER TABLE salary_entries DROP CONSTRAINT %I',
            check_constraint.conname
        );
    END LOOP;
END $$;

ALTER TABLE salary_entries
    ADD CONSTRAINT salary_entries_attendance_days_check
    CHECK (
        full_days >= 0
        AND half_days >= 0
        AND garment_days >= 0
        AND full_days + half_days + garment_days <= 31
    );

COMMIT;
