#!/bin/bash
# Creates the restricted role the API uses to run learner SQL.
# Schema-level grants live next to each schema (01_hospital.sql, 02_company.sql).
# The postgres entrypoint may source this file, so avoid shell options that leak (set -u).
set -e

if [ -z "${SANDBOX_RUNNER_PASSWORD:-}" ]; then
  echo "SANDBOX_RUNNER_PASSWORD must be set to create the sandbox_runner role." >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 \
     -v runner_password="$SANDBOX_RUNNER_PASSWORD" \
     --username "$POSTGRES_USER" \
     --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE sandbox_runner
    LOGIN PASSWORD :'runner_password'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
    CONNECTION LIMIT 20;

GRANT CONNECT ON DATABASE pgforge_sandbox TO sandbox_runner;

ALTER ROLE sandbox_runner SET statement_timeout = '2s';
ALTER ROLE sandbox_runner SET idle_in_transaction_session_timeout = '5s';
SQL
