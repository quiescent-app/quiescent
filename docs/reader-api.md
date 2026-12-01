# Saved article Reader API

The Reader stores plain text on URL-backed resources. Requests require a Bearer token, and all resource lookups are scoped to the signed-in user.

| Request | Input | Result |
| --- | --- | --- |
| `POST /reader/resources` | `{ url, title, content }` | Returns resource metadata with `201` for a new item or `200` for an existing item. Repeat saves fill missing text and preserve complete snapshots and checkpoints. |
| `GET /reader/resources/:id` | Resource UUID | Returns resource metadata and its saved text. Missing text is represented by `content: null`. |
| `GET /reader/resources/by-url?url=...` | Article URL | Returns resource metadata, including `hasContent`. |
| `DELETE /reader/resources/:id` | Resource UUID | Deletes the resource and its reading history. Returns `204`. |
| `GET /reader/library` | | Lists the user's saved Reader resources and progress. |
| `GET /reader/library/pages` | Sort, type, source, and optional status and cursor | Returns paginated Library results by status. |

Snapshot requests have a 512 KiB JSON body limit. URL normalization removes fragments before matching. Resource responses use `Cache-Control: no-store`. Invalid input returns `400`, missing authentication returns `401`, and missing or inaccessible resources return `404`.

Existing development databases use the [database workflow](database-workflows.md) to apply Reader schema changes.
