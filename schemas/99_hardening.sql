-- Second line of defence behind the API's SQL guard. sandbox_admin is a superuser
-- and therefore unaffected by these revocations.

REVOKE EXECUTE ON FUNCTION pg_catalog.pg_sleep(double precision) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION pg_catalog.pg_sleep_for(interval) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION pg_catalog.pg_sleep_until(timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION pg_catalog.pg_notify(text, text) FROM PUBLIC;

-- Learner sessions share one role, so they could otherwise signal each other
-- (the API guard can be side-stepped through query_to_xml('...') and similar).
REVOKE EXECUTE ON FUNCTION pg_catalog.pg_terminate_backend(integer, bigint) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION pg_catalog.pg_cancel_backend(integer) FROM PUBLIC;

-- Every advisory-lock function: pg_advisory_* and the pg_try_advisory_* variants.
-- Note: Npgsql calls pg_advisory_unlock_all() on pool reset only when statements are
-- prepared, so leave auto-prepare disabled for the sandbox connection.
DO $$
DECLARE
    fn regprocedure;
BEGIN
    FOR fn IN
        SELECT p.oid::regprocedure
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'pg_catalog'
          AND (p.proname LIKE 'pg\_advisory\_%' OR p.proname LIKE 'pg\_try\_advisory\_%')
    LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', fn);
    END LOOP;
END
$$;

-- sandbox_runner must never be able to create objects in any schema.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

DO $$
DECLARE
    schema_name name;
BEGIN
    FOR schema_name IN
        SELECT nspname
        FROM pg_catalog.pg_namespace
        WHERE nspname !~ '^pg_(toast|temp)'
    LOOP
        EXECUTE format('REVOKE CREATE ON SCHEMA %I FROM sandbox_runner', schema_name);

        IF has_schema_privilege('sandbox_runner', schema_name, 'CREATE') THEN
            RAISE EXCEPTION 'sandbox_runner can still CREATE in schema %', schema_name;
        END IF;
    END LOOP;
END
$$;
