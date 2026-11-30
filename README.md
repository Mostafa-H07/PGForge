# PGForge

PGForge is an interactive PostgreSQL 16 practice and exam-prep workspace: an ASP.NET Core 8 API, a locked-down PostgreSQL sandbox, and a React + TypeScript frontend with a Monaco SQL editor. Learners write SQL against realistic seed data, and the API grades the result set, explains mismatches and warns about classic traps.

## Run locally

You need Docker with Compose.

```bash
cp .env.example .env        # then change the passwords
docker compose up --build -d
```

| Service | URL |
| --- | --- |
| Workspace | http://localhost:5173 |
| API | http://localhost:5000 |
| Swagger UI (Development only) | http://localhost:5000/swagger |
| Problem health | http://localhost:5000/api/health/problems |
| Sandbox database | `localhost:5434`, database `pgforge_sandbox`, user `sandbox_admin` |

Seed scripts and passwords are applied only when the database volume is first created. After changing anything in `schemas/` or a password in `.env`:

```bash
docker compose down -v && docker compose up --build -d
```

Problem YAML is mounted into the API and read at startup, so `docker compose restart api` is enough after editing `problems/`.

### Configuration

| Setting | Where | Purpose |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | `.env` | `sandbox_admin` (superuser) password |
| `SANDBOX_RUNNER_PASSWORD` | `.env` | password of the restricted role the API uses |
| `ASPNETCORE_ENVIRONMENT` | `.env` | `Development` enables Swagger; Compose defaults to `Production` |
| `Cors__AllowedOrigins__0` | API environment | allowed frontend origin(s); default `http://localhost:5173` |
| `ProblemsPath` | API environment | problem folder; default `/app/problems` |
| `VITE_API_URL` | frontend environment | API base URL |

## Architecture

```
frontend (React, Monaco)  ──HTTP──▶  api (ASP.NET Core 8, Npgsql)  ──▶  sandbox-db (PostgreSQL 16)
                                       ▲ problems/*.yaml                   ▲ schemas/*
```

1. At startup `ProblemCatalogService` loads and validates every YAML problem. Any validation error stops the API with a full list of what is wrong.
2. `ReferenceResultCache` runs each reference query once, retrying while the database starts. A problem whose reference fails, is truncated or returns no rows is logged and excluded.
3. On Run or Submit, `SqlStatementScanner` and `SqlGuard` check the SQL, `SandboxRunnerService` executes it, and `ResultComparer` compares it with the cached expected result.

Grading rules:

- Column names and their order must match exactly.
- Rows are compared as a multiset, unless the problem sets `orderSensitive: true`.
- Numeric columns are compared after rounding to 6 decimals, so `numeric` and `float8` answers are interchangeable. Everything else is compared exactly.

## Security model

Learner SQL is untrusted. Each layer assumes the one before it failed:

| Layer | What it does |
| --- | --- |
| SQL guard | Allows one `SELECT`/`WITH`/`VALUES`/`TABLE` statement and rejects dangerous function calls, ignoring literals and comments |
| Protocol | Npgsql SQL rewriting is off, so PostgreSQL itself refuses multi-statement input |
| Transaction | `READ ONLY` and always rolled back |
| Time limits | 2 s `statement_timeout`, plus a 4 s client-side limit that SQL cannot change |
| Result limits | 1,000 rows, 2,000 characters per cell |
| Role | `sandbox_runner`: not a superuser, no `CREATE` on any schema, 20 connections, default timeouts |
| Privileges | `schemas/99_hardening.sql` revokes sleep, `set_config`, advisory-lock, notify and backend-signal functions |
| Errors | Only SQLSTATE, message and hint reach the client; infrastructure errors are logged and replaced by a generic message |

`GET /api/problems/{id}/solution` is deliberately public: it powers "Reveal Solution Anyway".

## Add a problem

Append to a file in `problems/`:

```yaml
- id: hosp-join-04                    # unique
  schema: hospital                    # existing schema in schemas/
  section: "1. Joins & Outer Joins"   # numbered; sorted naturally
  difficulty: easy                    # easy | medium | hard
  mode: select                        # the only mode so far
  orderSensitive: false
  title: "Short title"
  prompt: "What to find. Output columns, in order: doctor_id, doctor_name."
  referenceSql: |
    SELECT doctor_id, doctor_name FROM doctors;
  efCoreReference: |
    var rows = await db.Doctors.Select(d => new { d.DoctorId, d.DoctorName }).ToListAsync();
  traps:
    - pattern: '\bLIMIT\s+1\b'        # .NET regex, case-insensitive
      warning: "Why this is usually wrong."
```

- The prompt must list every output column in order, because grading is strict about them.
- The reference must return between 1 and 1,000 rows.
- Trap patterns run against the learner's SQL with comments, strings and quoted identifiers blanked out. Put patterns in single quotes so backslashes stay literal.
- EF Core references use PascalCase column names (`doctor_id` → `DoctorId`).

Then run `docker compose restart api` and check `/api/health/problems`.

To add a schema, create `schemas/NN_name.sql` (numbered between `00` and `99`) with its tables, seed data and `GRANT`s to `sandbox_runner`, and recreate the volume.

## Verify

`scripts/verify.sh` submits every reference solution, replays the attack list and checks grading behaviour against a running stack. It needs bash, curl and jq:

```bash
scripts/verify.sh
```

Without a local jq (for example on Windows), run it in a container from the repository root:

```bash
docker run --rm --network pgforge_default -v "$PWD:/w:ro" -w /w alpine:3 \
  sh -c 'apk add -q bash curl jq && API_URL=http://api:8080 bash scripts/verify.sh'
```

Builds: `dotnet build backend/PgForge.Api` and `npm run build` in `frontend/`.

See [docs/HANDOFF.md](docs/HANDOFF.md) for the API contract and the roadmap.
