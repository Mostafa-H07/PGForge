# PGForge

PGForge is a PostgreSQL practice workspace with an ASP.NET Core 8 API, a PostgreSQL 16 sandbox, and a React + TypeScript frontend with Monaco SQL editing.

## Run locally

From the repository root, start the services with Docker Compose:

```powershell
docker compose up --build
```

Open the workspace at [http://localhost:5173](http://localhost:5173). The API and Swagger UI are available at [http://localhost:5000](http://localhost:5000) and [http://localhost:5000/swagger](http://localhost:5000/swagger).

The sandbox database is exposed on port `5434`. Seed schema SQL is loaded from `schemas/` when the database is initialized for the first time; use `docker compose down -v` to remove its persisted data and initialize it again.
