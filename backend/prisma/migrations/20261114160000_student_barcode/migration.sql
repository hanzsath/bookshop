BEGIN;

ALTER TABLE students
ADD COLUMN barcode VARCHAR(100);

ALTER TABLE students
ADD CONSTRAINT uq_student_barcode_per_company
UNIQUE (company_id, barcode);

COMMIT;
