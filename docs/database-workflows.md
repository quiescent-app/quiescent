# Database workflows

Quiescent uses **two separate database workflows**:

- **Local database development:** Developers generate and apply Drizzle migrations when changing an existing database.
- **Automated API testing (including CI):** Tests generate a fresh SQL schema from the TypeScript schema definitions and load it into isolated PGlite databases.

The `apps/web/api/drizzle/` migration directory is **committed to Git**. It is the shared migration history for development, staging, and production, but is not an input to the current API test flow.

## 1. Local development: Drizzle migrations

Use this workflow when you need to change the schema of an **existing development database**. Include the reviewed migration SQL and metadata in the same PR as the schema change.

1. Update the relevant TypeScript schema definition in `apps/web/api/schema/`.

2. From the **repository root**, generate a migration with a descriptive name:

   ```bash
   make db-generate NAME=add-example-column
   ```

3. **Review the generated SQL** in `apps/web/api/drizzle/` before applying it. Check for destructive operations or unexpected changes.

4. Confirm that `DATABASE_URL` points to the intended development database, then run:

   ```bash
   make db-migrate
   ```

5. Verify that the database schema and application behavior are correct.

### Shared migration history

- `apps/web/api/drizzle/` contains committed migration SQL files and Drizzle metadata. Commit both when generating a migration.
- Preserve migration history that has already been applied; add a new migration rather than rewriting an applied one.
- Coordinate database schema changes with the team and review their deployment order and compatibility.

## 2. API tests and CI: fresh PGlite databases

The automated test workflow does **not** read from `apps/web/api/drizzle/`.

From the repository root, run:

```bash
make test-api
```

This invokes the API package test script, which runs:

```bash
pnpm run test:schema && vitest run test
```

The flow is:

```text
TypeScript schema definitions
          |
          v
   drizzle-kit export
          |
          v
 test/database/schema.sql  (generated, ignored)
          |
          v
   createTestDatabase()
          |
          v
  New in-memory PGlite instance
          |
          v
 Execute generated SQL
          |
          v
 Run model integration tests
```

### How it works

1. `script/generate-test-schema.ts` executes `pnpm exec drizzle-kit export` and writes the result to `test/database/schema.sql`.
2. `test/database/database.ts` creates a new PGlite instance and executes that generated SQL.
3. Model integration tests use these isolated PGlite databases to exercise queries and constraints.
4. The test setup runs against the **current TypeScript schema definitions**, without depending on locally generated migration files or writing to Neon.

The generated `apps/web/api/test/database/schema.sql` file is ignored by Git because it is recreated before each test run.

### Neon connectivity check

`test/database/database.test.ts` also includes a separate read-only Neon health check (`SELECT 1`). It currently runs unconditionally and contacts the configured Neon database; it verifies connectivity, not schema compatibility. The schema export step also currently requires a syntactically valid `DATABASE_URL` because it loads the Drizzle configuration.

For isolated checks without Neon access, supply a dummy PostgreSQL URL for schema generation, then run Vitest excluding `test/database/database.test.ts`. Do not use production credentials for isolated tests. The normal `make test-api` command includes the live health check.

## 3. CI/CD and production database changes

- **CI**: runs the automated test flow; it does not need checked-in `drizzle/` files.
- **Deployment**: Apply reviewed, committed migrations explicitly against the intended database before releasing dependent application changes. Netlify builds do not run migrations. See the [staging](netlify-staging.md) and [production](netlify-production.md) setup guides.
- Verify committed migrations against a fresh test database separately: passing the exported-schema PGlite tests does not validate migration history.

> Note: `drizzle-kit export` produces SQL to initialize a **fresh** database. It will not apply incremental schema changes on an existing database.
