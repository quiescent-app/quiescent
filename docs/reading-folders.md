# Reading folders

`apps/web/api/schema/folder.schema.ts` is the source of truth for the folder database structure. It defines two tables:

| Table | Purpose |
| --- | --- |
| `reading_folders` | Folder ID, owner, name, color, creation time, and modification time. |
| `folder_readings` | Membership links containing a folder ID, resource ID, and owner ID. |

The schema defines case-insensitive per-account name uniqueness, trimmed names of 1–40 characters, the four allowed colors, membership uniqueness, lookup indexes, and ownership-enforcing composite foreign keys. Deleting a folder removes memberships while keeping readings. Deleting a reading or account cascades through memberships. Readings retain their sessions, progress, and annotations. Unfiled is calculated from readings with zero memberships.

`drizzle/` contains generated migration SQL and metadata, which are committed with the backend. The TypeScript schemas remain the source of truth. No runtime code or tests load handwritten folder SQL or call a stored mutation function. Tests export the TypeScript schemas through Drizzle Kit and create PGlite directly from that export.

The request flow is controller → service → model → database:

- `folder.controller.ts` parses HTTP fields and calls typed service methods.
- `folder.service.ts` owns input normalization, transaction boundaries, ownership and capacity decisions, application errors, and connection cleanup. Each write method starts a transaction and executes the queries returned by the model on that transaction connection. A failed membership replacement rolls back completely. Interactive transactions use the existing Neon package's WebSocket driver and Node 22+'s built-in WebSocket; existing HTTP database queries keep their current driver.
- `folder.model.ts` builds queries using the shared `database` import, like the other models: account row locking, folder and reading lookups, counts, and inserts/updates/deletes. It has no connection parameters, custom database types, transaction setup, business limits, or application errors. Query builders are lazy; passing them to the service's `transaction.execute()` ensures all write-operation checks and writes use the same transaction.

All endpoints require bearer-token authentication:

| Method | Path | Body |
| --- | --- | --- |
| GET | `/library/folders` | — |
| POST | `/library/folders` | `{ name, color?, readingIds? }` |
| PATCH | `/library/folders/:id` | `{ name?, color? }` |
| PUT | `/library/folders/:id/readings` | `{ readingIds }` |
| DELETE | `/library/folders/:id` | — |
| PUT | `/library/readings/:id/folders` | `{ folderIds }` |

Both PUT endpoints replace the complete selection. Validation and saving happen in the same transaction. Each write removes deselected memberships and skips existing pairs on insert. POST and PATCH return the saved folder. The two PUT responses contain only the edited selection (`{ id, readingIds }` or `{ resourceId, folderIds }`), and DELETE returns `{ id }`. The shared library state applies these responses locally and refreshes on navigation, focus, and reconnect.

Generate database changes from the schemas using the project's Drizzle workflow. This source reimplementation does not change the connected database or its applied migration history. A database using the previous `reading_folder_memberships` table must have its saved memberships preserved when applying the generated schema change; do not accept a drop-and-recreate operation that would lose them.

Verification:

- `test/models/folder.model.test.ts` runs queries and schema constraints against PGlite, using the shared database mock pattern from the other model tests.
- `test/services/folder.service.test.ts` mocks model queries and the transaction driver to check business rules, refusal of invalid writes, and connection cleanup.
- `test/controllers/folder.controller.test.ts` calls handlers with mocked services to check field parsing, validation, response data, and errors.
- `test/routes/folder.routes.test.ts` uses Supertest with mocked controllers to check route dispatch, authentication, request parsing middleware, and error handling.
- `test/integration/folders.test.ts` preserves the database rollback regression and exercises the shared-reading lifecycle through the actual API against PGlite.
- `pnpm --filter ./apps/web/api test` regenerates the test database from `schema/` and runs all API tests.
- `pnpm --filter ./apps/web/ui test` checks the Library folder controls and dialogs.
