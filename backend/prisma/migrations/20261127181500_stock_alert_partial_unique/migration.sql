-- Replace the historical unconditional unique constraint with the intended
-- unresolved-only invariant. database/schema.sql creates the corrected index
-- for new bootstrap installations; this migration accepts that state as a
-- validated no-op so bootstrap-plus-migrations remains consistent.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

LOCK TABLE public.stock_alerts IN ACCESS EXCLUSIVE MODE;

DO $migration$
DECLARE
    alert_table OID := 'public.stock_alerts'::regclass;
    existing_constraint RECORD;
    corrected_index RECORD;
    single_item_unique_indexes INTEGER;
BEGIN
    IF EXISTS (
        SELECT item_id
        FROM public.stock_alerts
        WHERE resolved_at IS NULL
        GROUP BY item_id
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Cannot migrate stock alerts: duplicate unresolved alerts exist';
    END IF;

    SELECT c.oid, c.contype, c.condeferrable, c.condeferred,
           c.conindid, pg_get_constraintdef(c.oid, true) AS definition
    INTO existing_constraint
    FROM pg_constraint c
    WHERE c.conrelid = alert_table
      AND c.conname = 'uq_unresolved_alert_per_item';

    SELECT ix.indexrelid, ix.indisunique, ix.indisvalid, ix.indisready,
           ix.indnkeyatts, ix.indnatts, ix.indimmediate,
           pg_get_expr(ix.indpred, ix.indrelid) AS predicate,
           ix.indkey[0] AS first_key_attnum
    INTO corrected_index
    FROM pg_index ix
    WHERE ix.indexrelid = to_regclass('public.uq_unresolved_alert_per_item')
      AND ix.indrelid = alert_table;

    SELECT count(*)
    INTO single_item_unique_indexes
    FROM pg_index ix
    WHERE ix.indrelid = alert_table
      AND ix.indisunique
      AND ix.indnkeyatts = 1
      AND ix.indkey[0] = (
          SELECT a.attnum
          FROM pg_attribute a
          WHERE a.attrelid = alert_table
            AND a.attname = 'item_id'
            AND NOT a.attisdropped
      );

    IF existing_constraint.oid IS NOT NULL THEN
        IF existing_constraint.contype <> 'u'
           OR existing_constraint.condeferrable IS DISTINCT FROM TRUE
           OR existing_constraint.condeferred IS DISTINCT FROM TRUE
           OR existing_constraint.definition <> 'UNIQUE (item_id) DEFERRABLE INITIALLY DEFERRED'
           OR single_item_unique_indexes <> 1
           OR existing_constraint.conindid IS DISTINCT FROM corrected_index.indexrelid
           OR corrected_index.indisunique IS DISTINCT FROM TRUE
           OR corrected_index.indisvalid IS DISTINCT FROM TRUE
           OR corrected_index.indisready IS DISTINCT FROM TRUE
           OR corrected_index.indimmediate IS DISTINCT FROM FALSE
           OR corrected_index.indnkeyatts <> 1
           OR corrected_index.indnatts <> 1
           OR corrected_index.predicate IS NOT NULL
           OR corrected_index.first_key_attnum IS DISTINCT FROM (
               SELECT a.attnum
               FROM pg_attribute a
               WHERE a.attrelid = alert_table
                 AND a.attname = 'item_id'
                 AND NOT a.attisdropped
           ) THEN
            RAISE EXCEPTION
                'Cannot migrate stock alerts: existing constraint/index does not match the expected unconditional deferred definition';
        END IF;

        EXECUTE 'ALTER TABLE public.stock_alerts DROP CONSTRAINT uq_unresolved_alert_per_item';
        EXECUTE 'CREATE UNIQUE INDEX uq_unresolved_alert_per_item ON public.stock_alerts (item_id) WHERE resolved_at IS NULL';
    ELSIF corrected_index.indexrelid IS NOT NULL THEN
        IF corrected_index.indisunique IS DISTINCT FROM TRUE
           OR corrected_index.indisvalid IS DISTINCT FROM TRUE
           OR corrected_index.indisready IS DISTINCT FROM TRUE
           OR corrected_index.indimmediate IS DISTINCT FROM TRUE
           OR corrected_index.indnkeyatts <> 1
           OR corrected_index.indnatts <> 1
           OR corrected_index.predicate IS DISTINCT FROM '(resolved_at IS NULL)'
           OR corrected_index.first_key_attnum IS DISTINCT FROM (
               SELECT a.attnum
               FROM pg_attribute a
               WHERE a.attrelid = alert_table
                 AND a.attname = 'item_id'
                 AND NOT a.attisdropped
           )
           OR single_item_unique_indexes <> 1 THEN
            RAISE EXCEPTION
                'Cannot migrate stock alerts: existing index does not match the expected partial unique definition';
        END IF;
        -- The corrected bootstrap schema already establishes the invariant.
    ELSE
        RAISE EXCEPTION
            'Cannot migrate stock alerts: expected old constraint or corrected partial index was not found';
    END IF;
END
$migration$;

COMMIT;
