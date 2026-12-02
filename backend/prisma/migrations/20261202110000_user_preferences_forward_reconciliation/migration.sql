BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $migration$
DECLARE
    preferences_table OID;
    users_table OID := 'public.users'::regclass;
    users_id_attnum SMALLINT;
    table_preexisted BOOLEAN;
    column_count INTEGER;
    user_id_column RECORD;
    value_column RECORD;
    updated_at_column RECORD;
    user_id_default TEXT;
    value_default TEXT;
    updated_at_default TEXT;
    primary_key_count INTEGER;
    expected_primary_key_count INTEGER;
    cascade_foreign_key_count INTEGER;
    total_constraints INTEGER;
    total_indexes INTEGER;
BEGIN
    table_preexisted := to_regclass('public.user_preferences') IS NOT NULL;

    IF NOT table_preexisted THEN
        CREATE TABLE public.user_preferences (
            user_id UUID NOT NULL,
            value JSONB NOT NULL DEFAULT '{}'::jsonb,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT user_preferences_pkey PRIMARY KEY (user_id),
            CONSTRAINT user_preferences_user_id_fkey
                FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE
        );
    END IF;

    preferences_table := to_regclass('public.user_preferences');
    IF preferences_table IS NULL THEN
        RAISE EXCEPTION 'Cannot reconcile user_preferences: relation was not created';
    END IF;

    SELECT a.attnum INTO users_id_attnum
    FROM pg_attribute a
    WHERE a.attrelid = users_table
      AND a.attname = 'id'
      AND NOT a.attisdropped;

    SELECT count(*) INTO column_count
    FROM pg_attribute a
    WHERE a.attrelid = preferences_table
      AND a.attnum > 0
      AND NOT a.attisdropped;

    IF column_count <> 3 THEN
        RAISE EXCEPTION 'Cannot reconcile user_preferences: expected exactly three columns';
    END IF;

    SELECT a.attnum, a.atttypid, a.atttypmod, a.attnotnull,
           a.attgenerated, a.attidentity
    INTO user_id_column
    FROM pg_attribute a
    WHERE a.attrelid = preferences_table
      AND a.attname = 'user_id'
      AND NOT a.attisdropped;

    SELECT a.attnum, a.atttypid, a.atttypmod, a.attnotnull,
           a.attgenerated, a.attidentity
    INTO value_column
    FROM pg_attribute a
    WHERE a.attrelid = preferences_table
      AND a.attname = 'value'
      AND NOT a.attisdropped;

    SELECT a.attnum, a.atttypid, a.atttypmod, a.attnotnull,
           a.attgenerated, a.attidentity
    INTO updated_at_column
    FROM pg_attribute a
    WHERE a.attrelid = preferences_table
      AND a.attname = 'updated_at'
      AND NOT a.attisdropped;

    SELECT pg_get_expr(d.adbin, d.adrelid)
    INTO user_id_default
    FROM pg_attrdef d
    WHERE d.adrelid = preferences_table
      AND d.adnum = user_id_column.attnum;

    SELECT pg_get_expr(d.adbin, d.adrelid)
    INTO value_default
    FROM pg_attrdef d
    WHERE d.adrelid = preferences_table
      AND d.adnum = value_column.attnum;

    SELECT pg_get_expr(d.adbin, d.adrelid)
    INTO updated_at_default
    FROM pg_attrdef d
    WHERE d.adrelid = preferences_table
      AND d.adnum = updated_at_column.attnum;

    IF user_id_column.attnum IS NULL
       OR user_id_column.atttypid <> 'pg_catalog.uuid'::regtype
       OR user_id_column.atttypmod <> -1
       OR user_id_column.attnotnull IS DISTINCT FROM TRUE
       OR user_id_column.attgenerated <> ''
       OR user_id_column.attidentity <> ''
       OR user_id_default IS NOT NULL
       OR value_column.attnum IS NULL
       OR value_column.atttypid <> 'pg_catalog.jsonb'::regtype
       OR value_column.atttypmod <> -1
       OR value_column.attnotnull IS DISTINCT FROM TRUE
       OR value_column.attgenerated <> ''
       OR value_column.attidentity <> ''
       OR value_default IS DISTINCT FROM '''{}''::jsonb'
       OR updated_at_column.attnum IS NULL
       OR updated_at_column.atttypid <> 'timestamp with time zone'::regtype
       OR updated_at_column.atttypmod <> -1
       OR updated_at_column.attnotnull IS DISTINCT FROM TRUE
       OR updated_at_column.attgenerated <> ''
       OR updated_at_column.attidentity <> ''
       OR updated_at_default IS DISTINCT FROM 'CURRENT_TIMESTAMP' THEN
        RAISE EXCEPTION 'Cannot reconcile user_preferences: column definitions do not match the required contract';
    END IF;

    SELECT count(*) INTO primary_key_count
    FROM pg_constraint c
    WHERE c.conrelid = preferences_table
      AND c.contype = 'p'
      AND c.conkey = ARRAY[user_id_column.attnum]::smallint[]
      AND NOT c.condeferrable
      AND NOT c.condeferred
      AND c.convalidated;

    SELECT count(*) INTO expected_primary_key_count
    FROM pg_constraint c
    WHERE c.conrelid = preferences_table
      AND c.contype = 'p';

    SELECT count(*) INTO cascade_foreign_key_count
    FROM pg_constraint c
    WHERE c.conrelid = preferences_table
      AND c.contype = 'f'
      AND c.conkey = ARRAY[user_id_column.attnum]::smallint[]
      AND c.confrelid = users_table
      AND c.confkey = ARRAY[users_id_attnum]::smallint[]
      AND c.confdeltype = 'c'
      AND c.confupdtype = 'a'
      AND NOT c.condeferrable
      AND NOT c.condeferred
      AND c.convalidated;

    SELECT count(*) INTO total_constraints
    FROM pg_constraint c
    WHERE c.conrelid = preferences_table;

    SELECT count(*) INTO total_indexes
    FROM pg_index i
    WHERE i.indrelid = preferences_table;

    IF primary_key_count <> 1
       OR expected_primary_key_count <> 1
       OR cascade_foreign_key_count <> 1
       OR total_constraints <> 2
       OR total_indexes <> 1 THEN
        RAISE EXCEPTION 'Cannot reconcile user_preferences: primary key or cascading user foreign key is incompatible';
    END IF;

    -- Existing preference rows are intentionally never read or rewritten.
    -- A pre-existing empty or partial table fails above rather than being repaired.
    IF table_preexisted AND NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = preferences_table
          AND c.contype = 'f'
          AND c.confrelid = users_table
    ) THEN
        RAISE EXCEPTION 'Cannot reconcile user_preferences: existing table is incompatible';
    END IF;
END
$migration$;

COMMIT;
