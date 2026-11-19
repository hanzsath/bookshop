BEGIN;

ALTER TABLE students
DROP CONSTRAINT uq_student_barcode_per_company;

COMMIT;
