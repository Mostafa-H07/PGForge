# Data Engineering Roadmap & 100k EGP Execution Plan

A two-track system to earn **100,000 EGP (~$2,000 USD)** in **2–4 months** using your current Python, ML, and C# skills while systematically closing your Data Engineering gaps to become job-ready.

---

## 1. The Target Math & Weekly Time Split

Assuming **18–22 free hours/week** outside university lectures and labs:
* **12–14 hrs/week → Track 1 (Cash Now):** Directly generating USD income.
* **6–8 hrs/week → Track 2 (Data Engineering Ramp):** Building the DE stack + 1 end-to-end capstone project.

| Income Mix | Target Rate | Total Effort Needed | Estimated Timeline (~13 hrs/wk) |
| :--- | :--- | :--- | :--- |
| **AI Coding / STEM Evaluation** (Primary) | $12–$20 / hr | ~120–160 hrs | ~10–12 weeks |
| **Python / Data Micro-Gigs** (Booster) | $100–$250 / gig | 3–5 small gigs | Cuts timeline to ~6–8 weeks |

---

## 2. Track 1: Cash-Now Execution Plan (Months 1–3)

### Step 0: Egypt Payout Setup (Complete in Week 1)
- [ ] Create and verify an **AirTM** account (widely supported on Outlier; converts USD to EGP via local/InstaPay routes).
- [ ] Create and verify a **Payoneer** account (standard payout for Upwork and contractor platforms).
- [ ] *(Optional once $300–$500 lands)* Check opening a **USD sub-account** at a local bank (e.g., CIB, QNB, or Banque Misr) so you aren't forced to convert all earnings at once.

### Channel A: AI Coding & STEM Evaluation Platforms (Fastest Start)
Apply to all four in Week 1 so task dry spells on one platform don't stall your weekly hours:
- [ ] **Outlier.ai** — Coding / Python / STEM & Arabic-English bilingual tracks (accepts Egyptian applicants).
- [ ] **DataAnnotation.tech** — Coding & STEM assessment (higher hourly rate, stricter onboarding test).
- [ ] **Micro1** — AI/Python contractor pool.
- [ ] **Turing** — Remote developer & LLM training assessments.

**Assessment & Account Survival Rules:**
- **NEVER use a VPN or proxy** while applying or working—instant permanent ban.
- **Never copy-paste LLM output** into assessment boxes; platforms monitor paste events and writing style.
- Write clean, modular Python with **type hints** and explicit **edge-case handling**.
- When comparing two AI responses, justify your rating with concrete engineering criteria (time/space complexity, silent bugs, `NULL`/edge-case handling, readability) rather than vague praise.

### Channel B: Productized Freelance Micro-Gigs (Weeks 2–12)
Avoid bidding on broad enterprise data-warehouse jobs. Pitch **fixed-scope, 2–4 day deliverables ($75–$250 each)**:
- [ ] **Gig 1 — Automated Web Scraping & Cleaning → PostgreSQL / CSV:** Python (`requests`, `BeautifulSoup` / `Playwright`, `pandas`) scripts extracting prices, leads, or listings into clean tables.
- [ ] **Gig 2 — PDF / Excel Report Automation:** Python scripts parsing messy invoices, lab sheets, or multi-tab spreadsheets into structured outputs.
- [ ] **Gig 3 — Interactive Streamlit Data / ML Dashboards:** Wrapping a client's CSV dataset or ML model into a clean, deployed Streamlit app.

**Where to Pitch:**
- [ ] **Upwork:** Filter for jobs posted `< 1 hour ago` with `< 10 proposals`.
- [ ] **Mostaql & Khamsat:** Target Arabic-speaking GCC clients who need Python/data automation (lower competition than global boards).

---

## 3. Track 2: 8-Week Data Engineering Roadmap

Designed to close your exact gaps in the order technical interviews test them.

### Weeks 1–2: Advanced PostgreSQL
- [ ] Master **CTEs** (`WITH` and `WITH RECURSIVE`).
- [ ] Master **Window Functions**: `ROW_NUMBER()`, `RANK()`, `DENSE_RANK()`, `LAG()`, `LEAD()`, and rolling frames (`ROWS BETWEEN ...`).
- [ ] Master **Correlated Subqueries**, `EXISTS` / `NOT EXISTS`, `LATERAL` joins, and **Relational Division**.
- [ ] **Proof:** Complete course Sections 4–7 + solve **25 Medium/Hard problems** from `SQLproblemsAndExplanation.pdf` (DataLemur & PGExercises).

### Week 3: Docker Compose + Python ETL
- [ ] Learn multi-container networking (connecting via service names like `host="postgres"`), `.env` configuration, and persistent volumes.
- [ ] Write idempotent ingestion scripts in Python (`psycopg3` or `SQLAlchemy`) using `INSERT ... ON CONFLICT DO UPDATE`.
- [ ] **Proof:** Build a 2-container `docker-compose.yml` (PostgreSQL + Python extractor) that pulls live data from a public REST API into a `raw` schema.

### Week 4: Dimensional Modeling & ELT
- [ ] Understand **ETL** (transform in Python before load) vs. **ELT** (load raw data first, transform in SQL—modern standard).
- [ ] Learn **Star Schema** design: **Fact tables** (events/metrics) vs. **Dimension tables** (users, dates, products).
- [ ] Understand Slowly Changing Dimensions (**SCD Type 1 & Type 2**).
- [ ] **Proof:** Design a Star Schema (ERD + SQL DDL) for an e-commerce, transit, or live API dataset.

### Week 5: dbt (Data Build Tool)
- [ ] Complete the free **dbt Fundamentals** course (~5 hours).
- [ ] Structure models into layers: `staging` → `intermediate` → `marts` using `ref()`.
- [ ] Add automated data quality tests (`unique`, `not_null`, `relationships`, `accepted_values`).
- [ ] **Proof:** Wire `dbt-postgres` directly onto your Week 3 PostgreSQL container to transform `raw` tables into your Week 4 Star Schema.

### Week 6: Orchestration (Airflow or Prefect)
- [ ] Learn DAGs, task dependencies, retries, backfills, scheduling, and failure alerts.
- [ ] **Proof:** Wrap your Week 3–5 pipeline (`Extract API` → `Load Raw` → `dbt run` → `dbt test`) into a scheduled **Apache Airflow** (via Docker Compose) or **Prefect** workflow.

### Week 7: PySpark & Cloud Warehouses
- [ ] Learn Spark DataFrames, lazy evaluation, partitioning, and writing/reading **Parquet** files.
- [ ] Explore a free cloud warehouse sandbox (**BigQuery Sandbox** or **Snowflake Free Trial**).
- [ ] **Proof:** Rewrite one heavy transformation in **PySpark** (locally in Docker/WSL), output partitioned `.parquet` files, and load a sample into BigQuery Sandbox.

### Week 8: Capstone Polish & CV Packaging
- [ ] Add an architecture diagram and clean `README.md` with one-command `docker compose up` instructions.
- [ ] Add a **GitHub Actions** CI workflow that runs `dbt test` / pytest on push.
- [ ] Update your CV to highlight both flagship systems.

---

## 4. Portfolio & Job Hunt Strategy (Month 3+)

### Flagship CV Projects
1. **End-to-End Automated ELT Pipeline** *(Python, PostgreSQL, Docker Compose, dbt, Airflow/Prefect, PySpark)* — proves ingestion, dimensional modeling, testing, and orchestration.
2. **PGForge** *(ASP.NET Core 8, Npgsql, PostgreSQL 16, React, Docker)* — proves backend engineering, sandboxed DB security, and live cloud deployment.

### Job Search Workflow
- [ ] **HiringCafe:**
  1. Leave the main top search bar **EMPTY** (so it doesn't override filters).
  2. In the **Job Titles & Keywords** filter, use:
     `("Junior Data Engineer" OR "Analytics Engineer" OR "Data Engineering Intern" OR "ETL Developer")`
  3. Filter by **Remote / EMEA** and **Last 7–14 days**.
  4. Upload your resume to HiringCafe's **Private Talent Network**.
- [ ] **LinkedIn & Wuzzuf:**
  - Target **Cairo/Giza hybrid** junior roles & internships.
  - Target **Remote GCC (UAE / Saudi Arabia)** startups (typically pay 2x–3x local Egyptian salaries and value Arabic/English fluency).
- [ ] *(Optional 2-week niche boost)* Learn **PostGIS** + **GeoPandas** only if applying to logistics, mobility, telecom, or satellite-AI companies asking for spatial skills.

---

## 5. Weekly Operating Routine

| Day | Track 1 — Cash (~13 hrs/wk) | Track 2 — DE Ramp (~7 hrs/wk) |
| :--- | :--- | :--- |
| **Sun–Tue** *(College heavy)* | 1.5 hrs/day AI evaluation tasks | 1 hr/day SQL / dbt / Docker drills |
| **Wed–Thu** | 2 hrs/day AI evaluation + 3 Upwork/Mostaql proposals | 1 hr/day building that week's pipeline step |
| **Fri–Sat** *(Deep work)* | 4.5 hrs split across tasks or active freelance gig | 2 hrs wiring up the weekly Docker/dbt/Airflow milestone |