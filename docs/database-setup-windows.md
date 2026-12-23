# Database setup on Windows (native PostgreSQL + PostGIS)

GUDBI does **not** use Docker or containers. PostgreSQL with the PostGIS extension is installed directly on Windows and runs as a Windows service. This guide matches the database design in [11 · Database Design](11-database-design.md): PostgreSQL 16 + PostGIS 3, SRID 4326.

> Status: guide written for Notion task 43. Versions and installer names are checked again at install time; update this page if they change.

## 1. Install PostgreSQL 16

Use the official EDB installer. It needs a Windows administrator prompt.

```powershell
winget install --id PostgreSQL.PostgreSQL.16 -e
```

Or download "PostgreSQL 16 for Windows x86-64" from https://www.postgresql.org/download/windows/.

During setup:

- Keep the default components: **PostgreSQL Server**, **pgAdmin 4**, **Stack Builder**, **Command Line Tools**.
- Choose a password for the `postgres` superuser. Keep it in a password manager; it never goes in the repository.
- Port `5432`, default locale.

The installer registers a Windows service named `postgresql-x64-16` that starts automatically.

## 2. Install PostGIS 3

1. Open **Stack Builder** from the Start menu (installed with PostgreSQL).
2. Select the `PostgreSQL 16 on port 5432` installation.
3. Under **Spatial Extensions**, choose the latest **PostGIS 3.x Bundle for PostgreSQL 16**.
4. Accept the defaults, but untick **Create spatial database** (not needed) and **Allow Out-db Rasters** (GUDBI uses no rasters; leaving it off stops the database reading arbitrary files).

If Stack Builder freezes while downloading, close it and run the bundle installer directly from the official site, `https://download.osgeo.org/postgis/windows/pg16/` (older versions are in `archive/`); check it against the `.md5` file published next to it.

## 3. Add the command-line tools to PATH (optional)

So `psql` works in any new terminal, add this folder to your user PATH:

```
C:\Program Files\PostgreSQL\16\bin
```

## 4. Create the GUDBI role and databases

**Quickest:** from the repo root run

```powershell
node scripts/setup-local-db.mjs
```

It asks for the `postgres` password (hidden), creates `gudbi_owner` (owns the tables, runs migrations) and `gudbi_app` (the backend's runtime role: owns nothing, cannot change or delete audit entries) with generated passwords, creates both databases with PostGIS, and writes `DATABASE_URL`, `TEST_DATABASE_URL`, `APP_DATABASE_URL` and `TEST_APP_DATABASE_URL` into `.env`. Nothing secret is printed, even on errors. It is safe to run again (it rotates both passwords; restart the backend afterwards). Then skip to step 6.

**Upgrading a setup from before the GUDBI rename:** stop the backend (a database cannot be renamed while anything is connected to it), run the same command, then `pnpm db:migrate`. The script renames `gaarsi_owner`, `gaarsi_app`, `gaarsi_dev` and `gaarsi_test` to their `gudbi_` names in place, so data, ownership and grants are kept. The migration `1798243200000_rename-gaarsi-to-gudbi` renames the database functions the same way.

**Manually:** open **SQL Shell (psql)** or run `psql -U postgres`, then:

```sql
-- Owner role used by migrations. Pick your own strong password.
CREATE ROLE gudbi_owner WITH LOGIN PASSWORD 'choose-a-strong-password';
CREATE ROLE gudbi_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'another-strong-password';

CREATE DATABASE gudbi_dev  OWNER gudbi_owner;
CREATE DATABASE gudbi_test OWNER gudbi_owner;

-- PostGIS needs a superuser to install, so enable it once per database here.
\c gudbi_dev
CREATE EXTENSION IF NOT EXISTS postgis;
\c gudbi_test
CREATE EXTENSION IF NOT EXISTS postgis;
```

PostGIS must be enabled here, as `postgres`: it is not a trusted extension, and `gudbi_owner` is deliberately not a superuser. The first migration checks for it and stops with a clear message if it is missing. UUIDs use PostgreSQL's built-in `gen_random_uuid()`. The runtime role `gudbi_app` must exist before `pnpm db:migrate`: migration 004 grants it its privileges and stops with a clear message if it is missing.

## 5. Point the backend at the database

In the repo-root `.env` (copied from `.env.example`, never committed):

```
DATABASE_URL=postgresql://gudbi_owner:YOUR_PASSWORD@localhost:5432/gudbi_dev
TEST_DATABASE_URL=postgresql://gudbi_owner:YOUR_PASSWORD@localhost:5432/gudbi_test
```

Integration tests use `gudbi_test` and roll its migrations back and forward, so test runs never touch development data. If the password contains special characters such as `@`, `:` or `/`, URL-encode them.

## 6. Run migrations and check it works

```powershell
psql -U gudbi_owner -d gudbi_dev -c "SELECT postgis_full_version();"
pnpm db:migrate        # apply all pending migrations to DATABASE_URL
pnpm db:rollback       # undo the most recent migration
pnpm test              # includes the database integration tests when TEST_DATABASE_URL is set
```

With the backend running (`pnpm --filter backend dev`), `GET http://localhost:4000/health` returns `database.status: "ok"` with the PostgreSQL and PostGIS versions, or HTTP 503 with `database.status: "error"` when the database is down.

## Start, stop and status

The service starts with Windows. To control it, use the **Services** app (`services.msc`, service `postgresql-x64-16`) or an administrator terminal:

```powershell
Get-Service postgresql-x64-16
Stop-Service postgresql-x64-16
Start-Service postgresql-x64-16
```

Stopping it while you work on the mobile app frees memory for the Android emulator.

## CI

GitHub Actions installs PostgreSQL and PostGIS on the Ubuntu runner with `apt`. No service containers are used.

## Troubleshooting

| Symptom                                                                              | Check                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `connection refused` on port 5432                                                    | The `postgresql-x64-16` service is running                                                                                                                                                   |
| `password authentication failed`                                                     | The user and password in `DATABASE_URL` match the role you created                                                                                                                           |
| `could not open extension control file postgis`                                      | PostGIS bundle installed for **PostgreSQL 16** (step 2)                                                                                                                                      |
| `permission denied to create extension postgis`                                      | Run `CREATE EXTENSION postgis` as `postgres` (step 4)                                                                                                                                        |
| `could not load library "...postgis-3.dll": The specified module could not be found` | A dependency DLL is missing from `bin`. The PostGIS 3.6.2-1 bundle puts `libwinpthread-1.dll` only in `bin\postgisgui\`; copy it (as administrator) to `C:\Program Files\PostgreSQL\16\bin\` |
