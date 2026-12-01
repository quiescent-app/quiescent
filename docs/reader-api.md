# Saved article Reader API

The Reader stores plain text on URL-backed resources. Requests require a Bearer token, and all resource lookups are scoped to the signed-in user.

| Request | Input | Result |
| --- | --- | --- |
| `POST /reader/resources` | `{ url, title, content }` | Returns resource metadata with `201` for a new item or `200` for an existing item. Repeat saves fill missing text and preserve complete snapshots and checkpoints. |
| `GET /reader/resources/:id` | Resource UUID | Returns resource metadata and its saved text. Missing text is represented by `content: null`. |
| `GET /reader/resources/by-url?url=...` | Article URL | Returns resource metadata, including `hasContent`. |
| `DELETE /reader/resources/:id` | Resource UUID | Deletes the resource and its reading history. Returns `204`. |
| `GET /library` | Optional `sort` (`newest` or `oldest`), `type` (`article` or `pdf`), and `source` (domain or `Uploaded PDF`) | Returns all matching saved Reader resources and their progress. Sort uses the save date when specified and the last-opened date by default. |
| `POST /reader/sessions` | `{ resourceId }` | Opens or resumes an owned Reader resource. Returns its saved text and checkpoint. |
| `GET /reader/sessions/:id` | Session UUID | Returns the checkpoint and resource. |
| `PATCH /reader/sessions/:id/progress` | `{ progress, scrollOffset, revision, pageNumber? }` | Saves and returns a checkpoint. The optional page number defaults to `null`. Stale writes return `409`. |
| `DELETE /reader/sessions/:id` | Session UUID | Closes the reading session and keeps its checkpoint. Returns `204`. |

Snapshot requests have a 512 KiB JSON body limit. URL normalization removes fragments before matching. Resource and session responses use `Cache-Control: no-store`. Invalid input returns `400`, missing authentication returns `401`, and missing or inaccessible resources return `404`.

Existing development databases use the [database workflow](database-workflows.md) to apply Reader schema changes.
