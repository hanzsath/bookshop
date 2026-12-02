BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

LOCK TABLE public.items IN ACCESS EXCLUSIVE MODE;

DO $migration$
DECLARE
    items_table OID := 'public.items'::regclass;
    color_column RECORD;
    color_default TEXT;
BEGIN
    SELECT a.attnum, a.atttypid, a.atttypmod, a.attnotnull,
           a.attgenerated, a.attidentity
    INTO color_column
    FROM pg_attribute a
    WHERE a.attrelid = items_table
      AND a.attname = 'color_code'
      AND NOT a.attisdropped;

    IF color_column.attnum IS NULL THEN
        ALTER TABLE public.items ADD COLUMN color_code VARCHAR(7);
    ELSE
        SELECT pg_get_expr(d.adbin, d.adrelid)
        INTO color_default
        FROM pg_attrdef d
        WHERE d.adrelid = items_table
          AND d.adnum = color_column.attnum;

        IF color_column.atttypid <> 'pg_catalog.varchar'::regtype
           OR color_column.atttypmod <> 11
           OR color_column.attnotnull IS DISTINCT FROM FALSE
           OR color_column.attgenerated <> ''
           OR color_column.attidentity <> ''
           OR color_default IS NOT NULL THEN
            RAISE EXCEPTION
                'Cannot reconcile items.color_code: existing column is not nullable VARCHAR(7) without a default';
        END IF;
    END IF;
END
$migration$;

COMMIT;
