# PGForge — Handoff prompt

You are working in **PGForge**, an interactive PostgreSQL 16 practice and university exam-prep platform. This document describes the repo as it is now. Read it, confirm it against the files, then do the requested task.

## Stack and layout

Docker Compose runs three services. Passwords come from `.env` (copy `.env.example`).

- `sandbox-db`: postgres:16-alpine on port 5434, database `pgforge_sandbox`, superuser `sandbox_admin`; runs `schemas/*` in name order on first start.
- `api`: ASP.NET Core 8 on 5000→8080, connects as `sandbox_runner`, mounts `./problems` read-only.
- `frontend`: Vite dev server on 5173, `VITE_API_URL`.

```
.env.example                 POSTGRES_PASSWORD, SANDBOX_RUNNER_PASSWORD, ASPNETCORE_ENVIRONMENT
docker-compose.yml
schemas/
  00_roles.sh                creates sandbox_runner (connection limit, default timeouts)
  01_hospital.sql            4 tables, Egyptian cities, 409 appointments
  02_company.sql             Elmasri company schema, 54 employees, 4 levels under Franklin Wong
  03_company_final.sql       final-exam schema, exam column names, small hand-made data
  99_hardening.sql           revokes dangerous functions and CREATE
problems/
  hospital_full.yaml         21 problems
  company_full.yaml          12 problems
  company_final.yaml         20 final-exam problems; efCoreReference holds the relational algebra
backend/PgForge.Api/
  Program.cs                 DI, CORS, Swagger (Development only), Npgsql.EnableSqlRewriting=false
  Controllers/ProblemsController.cs
  Models/ProblemModels.cs    YAML specs and every DTO
  Services/
    ProblemCatalogService.cs   loads, validates and sorts YAML; fails startup on any error
    ReferenceResultCache.cs    BackgroundService; runs references once, excludes invalid problems
    SqlStatementScanner.cs     lexer: statements, first keyword, code-only SQL
    SqlGuard.cs                per-mode rules (ModeRules) and forbidden function calls
    SandboxRunnerService.cs    read-only execution, limits, error translation, metadata, previews
    SandboxQueryException.cs   display-safe failures: Query | Timeout | Unavailable
    ResultComparer.cs          columns, multiset rows, numeric tolerance, mismatch reasons
    SqlGraderService.cs        guard → traps → execute → compare
frontend/src/
  App.tsx                    selection lives in the URL hash (#/problem/{id})
  api/pgforgeApi.ts          typed client, readable error messages
  state/solvedProblems.ts    localStorage pgforge.solved-problem-ids
  state/drafts.ts            localStorage pgforge.draft.{id}
  components/SchemaSidebar.tsx   schema chips, schema → section groups, explorer, previews
  components/Splitter.tsx        draggable divider between workspace panels
  components/SqlWorkspace.tsx    Monaco editor, drafts, results, mismatch banner, error markers
scripts/verify.sh            end-to-end checks (bash, curl, jq)
```

## Execution model

Per query: open a connection as `sandbox_runner` → `BEGIN` → `SET TRANSACTION READ ONLY` (select mode), `SET LOCAL search_path TO "{schema}", public`, `SET LOCAL statement_timeout = '2000ms'` → run the SQL verbatim as one extended-protocol statement → always `ROLLBACK`.

- Results are requested in text format, so every PostgreSQL type renders. `numeric` loses its trailing zeros and booleans become `true`/`false`.
- Limits: 1,000 rows (`truncated`), 2,000 characters per cell (then `…`), 4 s client-side timeout.
- Npgsql SQL rewriting is off globally: use positional parameters (`$1`) and `NpgsqlBatch`, never `@name` or `;`-joined commands.
- Keep the connection string's `Maximum Pool Size` below the role's connection limit of 20, and leave auto-prepare off (pool reset would call the revoked `pg_advisory_unlock_all()`).

## API contract

JSON is camelCase. Errors are `{ "error": "…" }` or ProblemDetails. Until the reference cache is ready, problem endpoints and `/api/schemas` wait up to 10 s and then return 503.

| Endpoint | Returns |
| --- | --- |
| `GET /api/problems` | `ProblemSummaryDto[]`: id, schema, section, difficulty, title, mode |
| `GET /api/problems/{id}` | `ProblemDetailDto`: adds prompt, orderSensitive |
| `GET /api/problems/{id}/solution` | referenceSql, efCoreReference (intentionally public) |
| `POST /api/problems/{id}/run` | `GradeResponse`, no grading (`passed` is always false) |
| `POST /api/problems/{id}/submit` | `GradeResponse`, graded |
| `GET /api/schemas` | `{ name, problemCount }[]` |
| `GET /api/schemas/{schema}` | `TableSchemaDto[]`; 404 unless the schema is in the catalog |
| `GET /api/schemas/{schema}/tables/{table}/preview?limit=10` | `QueryResultTable`; limit 1–50, else 400 |
| `GET /api/health/problems` | `{ ready, total, ok, excluded, problems: [{ id, schema, status, error, referenceRowCount }] }`; status is `ok`, `error` or `pending`; HTTP 503 until ready |

- Request body for run and submit: `{ "sql": "…" }`.
- `QueryResultTable`: columns, columnTypes, rows (strings or null), truncated.
- `ColumnSchemaDto`: columnName, dataType, isNullable, defaultValue, isPrimaryKey, foreignKey (`"departments.department_id"` or null).
- `GradeResponse`: passed, actual, expected, trapWarnings, error, errorPosition, mismatchReason, missingRows, extraRows, referenceSql, efCoreReference.
  - `error` is only for guard and execution failures. `errorPosition` is a 1-based UTF-16 offset into the submitted SQL.
  - `missingRows` and `extraRows` hold at most 5 samples each.
  - The solutions are filled only when `passed`.

Mismatch reasons, in order of checking:

1. `Columns differ — expected [a, b], got [a]` (only the number of columns is compared; aliases may differ)
2. `Row count differs — expected 2, got more than 1000 (your result was truncated)`
3. `Row count differs — expected 7, got 9 (1 expected row missing, 3 unexpected rows)`
4. `1 expected row missing, 1 unexpected row` (same row count)
5. `Rows match but order differs` (only when orderSensitive)

## YAML problem spec

Every field is required except `orderSensitive` and `traps`. Unknown fields are rejected.

| Field | Rule |
| --- | --- |
| `id` | unique, case-insensitive |
| `schema` | SQL identifier matching a seeded schema |
| `section` | numbered per schema (`"1. …"`), no schema prefix, natural sort |
| `difficulty` | `easy`, `medium` or `hard`; the API returns `Easy`, `Medium`, `Hard` |
| `mode` | `select` |
| `title`, `prompt` | the prompt ends with `Output columns, in order: …` |
| `referenceSql` | passes the guard, returns 1–1,000 rows, uses unqualified table names |
| `efCoreReference` | PascalCase column names; raw SQL only where LINQ cannot express the query, with a comment saying why |
| `traps[].pattern` | .NET regex, case-insensitive, 100 ms timeout, matched against SQL with comments, strings and quoted identifiers blanked |
| `traps[].warning` | shown to the learner |

Sort order everywhere: schema → section → difficulty → title.

## Content invariants to preserve

- `hosp-sub-03`: no Cairo patient is older than 55; the result is non-empty and smaller than the table.
- `hosp-div-01` (patients 1 and 2) and `hosp-div-02` (patient 1) have different answers. Because patient 1 saw every doctor, **no doctor can have zero visits**: adding one would empty `hosp-div-02`.
- `hosp-div-03`: only doctor 2 saw all 23 Giza patients. Doctors 2 and 3 are tied for most appointments (43).
- `hosp-set-01`: doctor 4 was seen by 7 patients, 3 of whom also saw other doctors.
- Also kept: one doctor without a department, one empty department, two patients without visits, exactly one patient with a NULL city, three supervisor levels.
- `comp-rec-01`: 25 subordinates against 7 direct reports. `comp-join-03`: John Smith has a son named John.

Known weakness: in `comp-grp-02` the seed gives the same answer when `salary > 30000` is wrongly filtered in `WHERE`, so only the trap warning catches it.

## Working rules

- Backend builds without warnings; `npm run build` passes. No ORM, UI kit or SQL-parser package.
- Keep the `pgforge-dark` Monaco theme.
- Seed changes need `docker compose down -v && docker compose up --build -d`; problem changes need `docker compose restart api`.
- Run `scripts/verify.sh` before finishing (the README shows how without a local jq).

## Remaining work

1. **DML, view and procedure modes.** Add modes to `ProblemModes`, the catalog validation, `SqlGuard.Rules` and `ConfigureTransactionAsync` (only select mode is read-only). Grade by running a verification query inside the same transaction before the rollback. `sandbox_runner` has INSERT/UPDATE/DELETE grants but no CREATE, so views and procedures need a per-transaction schema or a separate role. Sequences advance even after a rollback.
2. **EXPLAIN tab.** Run `EXPLAIN` in the same read-only transaction. `EXPLAIN ANALYZE` executes the query, so keep the same limits.
3. **Mock exam.** Timed sets, hidden solutions and scores. `/solution` must become conditional, and progress has to move out of localStorage.
4. **Deployment (Vercel, Render, Neon).** Neon does not run `docker-entrypoint-initdb.d`, so write a migration/seed script that applies `schemas/` with psql. Neon's owner role is not a superuser, so the `pg_catalog` revokes in `99_hardening.sql` may be refused; rely on the guard, the read-only transaction and the timeouts, and re-check the attack list there. Serve a production frontend build instead of the Vite dev server, and set `Cors__AllowedOrigins__0` and `VITE_API_URL`.
5. **Tests and rate limiting.** There is no test project or CI yet; `SqlStatementScanner`, `SqlGuard` and `ResultComparer` are pure and easy to unit-test. Nothing limits requests per client, so 16 slow queries can occupy the whole pool.
6. **Data engineering track.** See `data_engineering_plan.md` (ecommerce schema).
