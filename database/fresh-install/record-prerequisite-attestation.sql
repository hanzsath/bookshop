-- Parameterized statement template for the future explicit bootstrap runner.
-- Bind $1 = baseline ID, $2 = baseline version, $3 = SHA-256 of
-- 0001-prerequisite-schema.sql. Execute in the SAME transaction as that file.
-- This statement is not standalone SQL and must not be run by an operator shell.
INSERT INTO public.installation_attestations (
    baseline_key,
    origin,
    baseline_id,
    baseline_version,
    baseline_sha256,
    verification_status
)
VALUES ('bookshop', 'fresh', $1::VARCHAR(80), $2::INTEGER, $3::VARCHAR(64), 'pending');
