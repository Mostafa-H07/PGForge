# PGForge — Interactive PostgreSQL Practice & Exam Platform

A multi-user, deployed SQL judging platform (like `sql-practice.com`) backed by a **real PostgreSQL 16 engine** instead of browser SQLite—supporting `LATERAL`, `>= ALL`, `EXCEPT`, `FULL OUTER JOIN`, `WITH RECURSIVE`, updatable views (`WITH CHECK OPTION`), and `PL/pgSQL` procedures, paired with **SQL ↔ C# EF Core LINQ** reference solutions.

## 1. System Architecture & \$0/Month Stack

| Layer | Tech Stack | Free Hosting | Purpose | 
| ----- | ----- | ----- | ----- | 
| **Frontend** | React 18 + TypeScript + Vite + Tailwind CSS + Monaco Editor | **Vercel** | SQL editor, schema/ER explorer, result diff viewer, mock exam timer | 
| **Backend API** | **ASP.NET Core 8 Web API (C#)** + **Npgsql** + **EF Core 8** | **Render** or **Fly.io** (Docker) | Problem loader, sandboxed SQL executor, result-set diff grader, trap detector | 
| **App Database** | PostgreSQL 16 (managed via EF Core Migrations) | **Neon** (Project 1) | Users, submissions, solved status, mock exam attempts, telemetry | 
| **Sandbox Database** | PostgreSQL 16 (isolated DB + restricted `sandbox_runner` role) | **Neon** (Project 2) | Read/rollback-only execution environment for student SQL | 
| **Local Dev & CI** | Docker Compose + GitHub Actions | **GitHub** | One-command local startup (`docker compose up`) + automated grader tests | 

## 2. Database & Security Model (Dual-DB Isolation)

1. **App DB (`pgforge_app`):** Owned by EF Core (`AppDbContext`). Stores `Users`, `Submissions`, `ExamSessions`, and `ProblemStats`.

2. **Sandbox DB (`pgforge_sandbox`):** Contains three PostgreSQL schemas:

   * `hospital` — Exact TA schema (`patients`, `doctors`, `departments`, `appointments`) seeded with exam traps (unassigned doctors, empty departments, zero-visit patients, supervisor hierarchies, tied max counts, division fixtures).

   * `company` — Classic Elmasri Company schema (`employee`, `department`, `dept_locations`, `project`, `works_on`, `dependent`).

   * `ecommerce` — Data Engineering analytics schema (`users`, `orders`, `order_items`, `events`, `products`).

3. **Forced Rollback Execution Engine:**

   * Backend connects to `pgforge_sandbox` using a restricted `sandbox_runner` role (`USAGE` + `SELECT/INSERT/UPDATE/DELETE` on schemas, **no** `SUPERUSER`, `CREATEDB`, `CREATEROLE`, or access to `pgforge_app`).

   * Every `/api/execute` or `/api/submit` request executes inside:

     ```
     BEGIN;
     SET LOCAL search_path TO hospital, public;
     SET LOCAL statement_timeout = '2000ms';
     -- Run user SQL (and verification SQL for DML/View/Procedure problems)
     ROLLBACK;
     
     ```

   * Guarantees zero state mutation across concurrent students while still allowing `INSERT`, `UPDATE`, `DELETE`, `CREATE VIEW`, and `CALL` procedure grading.

## 3. Repository Structure

```
pgforge/
├── docker-compose.yml                 # Boots frontend, api, app-db, sandbox-db
├── .env.example                       # Connection strings & optional OAuth keys
├── schemas/
│   ├── 00_roles.sql                   # Creates restricted sandbox_runner role
│   ├── hospital/
│   │   ├── ddl.sql                    # Hospital schema DDL
│   │   └── seed.sql                   # Edge-case exam seed data
│   ├── company/
│   │   ├── ddl.sql                    # Elmasri Company schema DDL
│   │   └── seed.sql
│   └── ecommerce/
│       ├── ddl.sql                    # DE analytics schema DDL
│       └── seed.sql
├── problems/                          # YAML problem bank (extensible without recompiling)
│   ├── 01_joins_traps.yaml
│   ├── 02_groupby_having.yaml
│   ├── 03_subqueries_all_any.yaml
│   ├── 04_division_sets.yaml
│   ├── 05_ctes_lateral_windows.yaml
│   └── 06_views_procedures.yaml
├── backend/
│   ├── PgForge.Api/
│   │   ├── Controllers/               # ProblemsController, ExecutionController, ExamsController
│   │   ├── Data/                      # AppDbContext + EF Core entities & migrations
│   │   ├── Models/                    # ProblemSpec, ExecutionRequest, GradeResult, TrapWarning
│   │   ├── Services/
│   │   │   ├── ProblemRepository.cs   # Loads & caches YAML problem files
│   │   │   ├── SandboxExecutor.cs     # Npgsql forced-rollback + timeout runner
│   │   │   ├── DiffGrader.cs          # Normalizes types/NULLs/ordering & diffs result sets
│   │   │   └── StaticTrapDetector.cs  # Regex/AST checks for !=, LIMIT 1 ties, COUNT(*)
│   │   ├── Dockerfile
│   │   └── Program.cs
│   └── PgForge.Tests/                 # xUnit tests verifying every reference_sql passes
└── frontend/
    ├── src/
    │   ├── components/
    │   │   ├── SqlEditor.tsx          # Monaco Editor with schema autocomplete & Ctrl+Enter
    │   │   ├── SchemaExplorer.tsx     # Tables, columns, PK/FK badges, Preview Top 10 button
    │   │   ├── ResultDiffView.tsx     # Actual vs. Expected table + Trap warnings
    │   │   └── ReferenceDrawer.tsx    # Toggle PostgreSQL vs. C# EF Core LINQ solution
    │   ├── pages/
    │   │   ├── WorkspacePage.tsx      # Split-pane coding workspace
    │   │   └── MockExamPage.tsx       # 60-minute timed exam simulator
    │   └── api/client.ts
    └── Dockerfile

```

## 4. Phased 6-Week Build Roadmap

| Phase | Timeline | Deliverables | Exit Criteria | 
| ----- | ----- | ----- | ----- | 
| **Phase 1: Sandbox & Grader** | Week 1 | `docker-compose.yml`, `hospital` + `company` DDL/seed, `SandboxExecutor.cs`, `DiffGrader.cs`, `/api/problems`, `/api/run`, `/api/submit` | All reference queries in YAML pass xUnit tests against real Postgres 16 | 
| **Phase 2: MVP Coding UI** | Week 2 | React + Vite + Monaco Editor, Schema Explorer sidebar, Result/Diff viewer, Static Trap Detector | Playable local MVP with 25+ Hospital & Company problems | 
| **Phase 3: DML, Views & Procedures** | Week 3 | Verification-query grading mode for `DML`, `WITH CHECK OPTION` views, and `PL/pgSQL` `CALL` procedures + SQL/EF Core toggle | 60+ problems covering 100% of Sections 1–7 + Elmasri Company | 
| **Phase 4: Cloud Deployment** | Week 4 | Deploy Frontend (Vercel), API (Render), App & Sandbox DBs (Neon), rate limiting, guest session IDs + optional GitHub OAuth | Live URL shared with university peers | 
| **Phase 5: Mock Exam & `EXPLAIN`** | Week 5 | 60-minute timed Mock Exam generator + `EXPLAIN (ANALYZE, FORMAT JSON)` query plan tab | Full exam simulation + query performance feedback | 
| **Phase 6: Telemetry & CV Polish** | Week 6 | Anonymized batch pass-rate & error analytics page, GitHub Actions CI, `README.md` architecture diagram | Production portfolio centerpiece with real student usage metrics | 
