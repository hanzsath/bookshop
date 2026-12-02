BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $migration$
DECLARE
    table_preexisted BOOLEAN := to_regclass('public.installation_attestations') IS NOT NULL;
    legacy_marker_created BOOLEAN := FALSE;
    attestation_table OID;
    columns_count INTEGER;
    constraints_count INTEGER;
    primary_key_count INTEGER;
    check_count INTEGER;
    invalid_columns INTEGER;
    marker_count INTEGER;
    marker RECORD;
BEGIN
    IF NOT table_preexisted THEN
        CREATE TABLE public.installation_attestations (
            baseline_key VARCHAR(32) PRIMARY KEY,
            origin VARCHAR(12) NOT NULL,
            baseline_id VARCHAR(80),
            baseline_version INTEGER,
            baseline_sha256 VARCHAR(64),
            schema_fingerprint VARCHAR(64),
            verification_status VARCHAR(12) NOT NULL DEFAULT 'pending',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            verified_at TIMESTAMPTZ,
            CONSTRAINT installation_attestations_key_check
                CHECK (baseline_key = 'bookshop'),
            CONSTRAINT installation_attestations_origin_check
                CHECK (origin IN ('fresh', 'legacy')),
            CONSTRAINT installation_attestations_status_check
                CHECK (verification_status IN ('pending', 'verified')),
            CONSTRAINT installation_attestations_origin_fields_check
                CHECK (
                    (origin = 'fresh'
                        AND baseline_id IS NOT NULL
                        AND baseline_version IS NOT NULL
                        AND baseline_sha256 ~ '^[0-9a-f]{64}$')
                    OR
                    (origin = 'legacy'
                        AND baseline_id IS NULL
                        AND baseline_version IS NULL
                        AND baseline_sha256 IS NULL)
                ),
            CONSTRAINT installation_attestations_verification_check
                CHECK (
                    (verification_status = 'pending' AND verified_at IS NULL)
                    OR
                    (verification_status = 'verified'
                        AND schema_fingerprint ~ '^[0-9a-f]{64}$'
                        AND verified_at IS NOT NULL)
                )
        );
    END IF;

    attestation_table := to_regclass('public.installation_attestations');
    IF attestation_table IS NULL THEN
        RAISE EXCEPTION 'Cannot attest installation: metadata relation is unavailable';
    END IF;

    SELECT count(*) INTO columns_count
    FROM pg_attribute a
    WHERE a.attrelid = attestation_table
      AND a.attnum > 0
      AND NOT a.attisdropped;

    SELECT count(*) INTO constraints_count
    FROM pg_constraint c
    WHERE c.conrelid = attestation_table;

    SELECT count(*) INTO primary_key_count
    FROM pg_constraint c
    WHERE c.conrelid = attestation_table
      AND c.contype = 'p'
      AND c.conname = 'installation_attestations_pkey'
      AND c.convalidated;

    SELECT count(*) INTO check_count
    FROM pg_constraint c
    WHERE c.conrelid = attestation_table
      AND c.contype = 'c'
      AND c.convalidated
      AND c.conname IN (
          'installation_attestations_key_check',
          'installation_attestations_origin_check',
          'installation_attestations_status_check',
          'installation_attestations_origin_fields_check',
          'installation_attestations_verification_check'
      );

    IF columns_count <> 9
       OR constraints_count <> 6
       OR primary_key_count <> 1
       OR check_count <> 5 THEN
        RAISE EXCEPTION 'Cannot attest installation: metadata schema is incompatible';
    END IF;

    SELECT count(*) INTO invalid_columns
    FROM (
        VALUES
            ('baseline_key', 'character varying(32)', TRUE, NULL::TEXT),
            ('origin', 'character varying(12)', TRUE, NULL::TEXT),
            ('baseline_id', 'character varying(80)', FALSE, NULL::TEXT),
            ('baseline_version', 'integer', FALSE, NULL::TEXT),
            ('baseline_sha256', 'character varying(64)', FALSE, NULL::TEXT),
            ('schema_fingerprint', 'character varying(64)', FALSE, NULL::TEXT),
            ('verification_status', 'character varying(12)', TRUE, '''pending''::character varying'),
            ('created_at', 'timestamp with time zone', TRUE, 'now()'),
            ('verified_at', 'timestamp with time zone', FALSE, NULL::TEXT)
    ) AS expected(column_name, type_name, is_not_null, default_expression)
    LEFT JOIN pg_attribute a
      ON a.attrelid = attestation_table
     AND a.attname = expected.column_name
     AND a.attnum > 0
     AND NOT a.attisdropped
    LEFT JOIN pg_attrdef d
      ON d.adrelid = a.attrelid
     AND d.adnum = a.attnum
    WHERE a.attnum IS NULL
       OR format_type(a.atttypid, a.atttypmod) <> expected.type_name
       OR a.attnotnull IS DISTINCT FROM expected.is_not_null
       OR pg_get_expr(d.adbin, d.adrelid) IS DISTINCT FROM expected.default_expression;

    IF invalid_columns <> 0 THEN
        RAISE EXCEPTION 'Cannot attest installation: metadata column definitions are incompatible';
    END IF;

    SELECT count(*) INTO marker_count
    FROM public.installation_attestations;

    IF NOT table_preexisted THEN
        IF marker_count <> 0 THEN
            RAISE EXCEPTION 'Cannot attest legacy installation: newly created metadata table is unexpectedly populated';
        END IF;

        INSERT INTO public.installation_attestations (
            baseline_key, origin, verification_status
        ) VALUES ('bookshop', 'legacy', 'pending');
        legacy_marker_created := TRUE;
    ELSIF marker_count <> 1 THEN
        RAISE EXCEPTION 'Cannot attest installation: expected exactly one pre-existing baseline marker';
    END IF;

    SELECT baseline_key, origin, baseline_id, baseline_version,
           baseline_sha256, schema_fingerprint, verification_status, verified_at
    INTO marker
    FROM public.installation_attestations;

    IF marker.baseline_key <> 'bookshop'
       OR marker.verification_status <> 'pending'
       OR marker.verified_at IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot attest installation: marker is not in the expected pending state';
    END IF;

    IF marker.origin = 'fresh' THEN
        IF marker.baseline_id <> 'bookshop-prerequisite-v1'
           OR marker.baseline_version <> 1
           OR marker.baseline_sha256 <> 'dbad3c08537aec56733261de6dc3d956bc06dda08864779d6a693acc967c7d86'
           OR marker.schema_fingerprint IS NOT NULL THEN
            RAISE EXCEPTION 'Cannot attest fresh installation: baseline marker does not match the reviewed manifest';
        END IF;
    ELSIF marker.origin = 'legacy' THEN
        IF NOT legacy_marker_created
           OR marker.baseline_id IS NOT NULL
           OR marker.baseline_version IS NOT NULL
           OR marker.baseline_sha256 IS NOT NULL
           OR marker.schema_fingerprint IS NOT NULL THEN
            RAISE EXCEPTION 'Cannot attest legacy installation: baseline fields must remain null until catalog verification';
        END IF;
    ELSE
        RAISE EXCEPTION 'Cannot attest installation: unknown initialization origin';
    END IF;
END
$migration$;

COMMIT;
