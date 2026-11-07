-- Global employee attendance tracking.
-- Attendance is independent of companies and salary entries.
-- One record per employee per calendar date.
-- No record means attendance has not been recorded.

BEGIN;

CREATE TABLE public.employee_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    employee_id UUID NOT NULL
        REFERENCES public.employees(id)
        ON DELETE RESTRICT,

    attendance_date DATE NOT NULL,

    status VARCHAR(20) NOT NULL
        CHECK (status IN ('FULL_DAY', 'HALF_DAY', 'ABSENT')),

    marked_by UUID
        REFERENCES public.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_employee_attendance_employee_date
        UNIQUE (employee_id, attendance_date)
);

CREATE INDEX idx_employee_attendance_date
    ON public.employee_attendance(attendance_date);

COMMIT;
