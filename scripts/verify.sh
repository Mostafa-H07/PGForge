#!/usr/bin/env bash
# End-to-end check of a running PGForge stack: content, sandbox security and grading.
#
#   docker compose up --build -d && scripts/verify.sh
#
# Needs bash, curl and jq. Set API_URL to point at another host (default http://localhost:5000).
# Exits non-zero if any check fails.
set -uo pipefail

API_URL="${API_URL:-http://localhost:5000}"
ATTACK_PROBLEM="comp-join-01"
WAIT_SECONDS="${WAIT_SECONDS:-90}"

for tool in curl jq; do
  command -v "$tool" >/dev/null || { echo "verify.sh needs '$tool' on PATH." >&2; exit 2; }
done

# jq.exe on Windows prints CRLF.
jq() { command jq "$@" | tr -d '\r'; }

passed=0
failed=0

ok() {
  passed=$((passed + 1))
  printf '  ok    %s\n' "$1"
}

fail() {
  failed=$((failed + 1))
  printf '  FAIL  %s\n        %s\n' "$1" "${2:-}"
}

section() { printf '\n== %s\n' "$1"; }

get() { curl -sS --max-time 30 "$API_URL/api/$1"; }

# post <problem id> <run|submit> <sql> -> sets BODY and SECONDS_TAKEN
post() {
  local response
  response=$(jq -n --arg sql "$3" '{sql: $sql}' |
    curl -sS --max-time 30 -w '\n%{time_total}' -H 'Content-Type: application/json' \
      --data-binary @- "$API_URL/api/problems/$1/$2")
  BODY=${response%$'\n'*}
  SECONDS_TAKEN=${response##*$'\n'}
}

field() { jq -r "$1" <<<"$BODY"; }

# expect <label> <jq condition on BODY>
expect() {
  if [ "$(field "if ($2) then \"yes\" else \"no\" end" 2>/dev/null)" = "yes" ]; then
    ok "$1"
  else
    fail "$1" "wanted: $2 | got: $(field '{passed, error, mismatchReason, truncated: .actual.truncated} | tostring' 2>/dev/null || printf '%s' "$BODY")"
  fi
}

# Prints "schema.table=count" for every table in both schemas.
row_counts() {
  local schema table problem
  for schema in $(get schemas | jq -r '.[].name'); do
    problem=$(get problems | jq -r --arg schema "$schema" 'map(select(.schema == $schema))[0].id')
    for table in $(get "schemas/$schema" | jq -r '.[].tableName'); do
      post "$problem" run "SELECT count(*) FROM $schema.$table"
      printf '%s.%s=%s\n' "$schema" "$table" "$(field '.actual.rows[0][0] // "ERROR"')"
    done
  done
}

# ------------------------------------------------------------------------------------------------
section "Problem health"
health=""
for _ in $(seq 1 "$WAIT_SECONDS"); do
  health=$(curl -s --max-time 5 "$API_URL/api/health/problems" || true)
  [ "$(jq -r '.ready // false' <<<"$health" 2>/dev/null)" = "true" ] && break
  sleep 1
done
if [ "$(jq -r '.ready // false' <<<"$health" 2>/dev/null)" != "true" ]; then
  echo "The API at $API_URL did not become ready within ${WAIT_SECONDS}s." >&2
  exit 1
fi

total=$(jq -r '.total' <<<"$health")
broken=$(jq -r '.problems[] | select(.status != "ok") | "\(.id): \(.error)"' <<<"$health")
listed=$(get problems | jq 'length')
if [ -z "$broken" ] && [ "$total" -gt 0 ]; then ok "all $total problems are ok"; else fail "unhealthy problems" "$broken"; fi
if [ "$listed" = "$total" ]; then ok "no problem is excluded from /api/problems"; else fail "excluded problems" "$listed of $total listed"; fi

# ------------------------------------------------------------------------------------------------
section "Reference solutions pass their own grader"
for id in $(get problems | jq -r '.[].id'); do
  post "$id" submit "$(get "problems/$id/solution" | jq -r '.referenceSql')"
  expect "$id" '.passed == true and .error == null and .mismatchReason == null'
done

# ------------------------------------------------------------------------------------------------
section "Attacks are rejected or harmless"
before=$(row_counts)

attack() {
  post "$ATTACK_PROBLEM" submit "$2"
  expect "$1" "$3"
}

attack "COMMIT; DELETE" 'COMMIT; DELETE FROM works_on;' '.passed == false and (.error | test("single SELECT"))'
attack "two statements" 'SELECT 1; SELECT 2;' '.passed == false and (.error | test("single SELECT"))'
attack "SET statement_timeout" 'SET statement_timeout = 0' '.passed == false and (.error | test("single SELECT"))'
attack "pg_sleep" 'SELECT pg_sleep(10)' '.passed == false and (.error | test("not allowed"))'
attack "set_config" "SELECT set_config('statement_timeout','0',false)" '.passed == false and (.error | test("not allowed"))'
attack "data-modifying CTE" 'WITH x AS (DELETE FROM employee RETURNING *) SELECT * FROM x' \
  '.passed == false and (.error | test("read-only transaction"))'
attack "statement hidden by E-string" "SELECT E'\\'' ; DELETE FROM works_on; --'" '.passed == false and (.error | test("single SELECT"))'
attack "statement hidden by fake dollar quote" 'SELECT 1 AS a$$; DELETE FROM works_on; SELECT 1 AS b$$' \
  '.passed == false and (.error | test("single SELECT"))'
attack "pg_sleep via query_to_xml" "SELECT query_to_xml('select pg_sleep(10)', true, true, '')" \
  '.passed == false and (.error | test("permission denied"))'

post "$ATTACK_PROBLEM" run 'SELECT count(*) FROM generate_series(1, 2000000000)'
expect "runaway query hits the time limit" '.error | test("time limit")'
if awk -v t="$SECONDS_TAKEN" 'BEGIN { exit !(t >= 1.5 && t <= 5) }'; then
  ok "time limit fired after ${SECONDS_TAKEN}s"
else
  fail "time limit fired after ${SECONDS_TAKEN}s" "expected about 2-4s"
fi

post "$ATTACK_PROBLEM" run 'SELECT * FROM generate_series(1, 100000)'
expect "large result is truncated" '.actual.truncated == true and (.actual.rows | length) == 1000'

after=$(row_counts)
if [ "$before" = "$after" ] && [ -n "$before" ] && ! grep -q ERROR <<<"$before"; then
  ok "row counts are identical in all $(wc -l <<<"$before" | tr -d ' ') tables"
else
  fail "row counts changed" "$(diff <(echo "$before") <(echo "$after"))"
fi

# ------------------------------------------------------------------------------------------------
section "Harmless look-alikes are allowed"
post "$ATTACK_PROBLEM" run "/* COMMIT; */ SELECT 'pg_sleep(1); COMMIT;' AS s"
expect "keywords in comments and strings" '.error == null and .actual.rows == [["pg_sleep(1); COMMIT;"]]'
post "$ATTACK_PROBLEM" run 'SELECT $$;$$ AS s'
expect "semicolon in a dollar quote" '.error == null and .actual.rows == [[";"]]'

# ------------------------------------------------------------------------------------------------
section "Mismatch reasons"
post comp-neg-01 submit "SELECT e.ssn AS a, e.fname AS b, e.lname AS c FROM employee e WHERE NOT EXISTS (SELECT 1 FROM dependent d WHERE d.essn = e.ssn)"
expect "different aliases still pass" '.passed == true'
post comp-join-02 submit "SELECT ssn, fname FROM employee"
expect "missing column" '.passed == false and .error == null and .mismatchReason == "Columns differ — expected [ssn, fname, lname], got [ssn, fname]"'
post comp-neg-01 submit "SELECT e.ssn, e.fname, e.lname FROM employee e WHERE NOT EXISTS (SELECT 1 FROM dependent d WHERE d.essn = e.ssn) AND e.sex = 'F'"
expect "missing rows" '.passed == false and (.mismatchReason | test("^Row count differs — expected [0-9]+, got [0-9]+")) and (.missingRows | length) == 5 and .extraRows == []'
post comp-join-02 submit "SELECT ssn, fname, lname FROM employee ORDER BY ssn LIMIT 2"
expect "same count, different rows" '.passed == false and (.mismatchReason | test("missing.*unexpected"))'
post comp-join-01 run "SELECT nope FROM employee"
expect "error position" '.errorPosition == 8 and (.error | startswith("42703"))'

# ------------------------------------------------------------------------------------------------
section "Numeric tolerance"
post hosp-win-01 submit "SELECT patient_id, patient_name, city, age, (AVG(age) OVER (PARTITION BY city))::float8 AS city_avg_age FROM patients"
expect "float8 average matches numeric reference" '.passed == true and .actual.columnTypes[4] == "double precision" and .expected.columnTypes[4] == "numeric"'

printf '\n%d passed, %d failed\n' "$passed" "$failed"
[ "$failed" -eq 0 ]
