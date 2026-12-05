# Saved article Reader API

The Reader stores plain text on URL-backed resources. Requests require a Bearer token, and all resource lookups are scoped to the signed-in user.

| Request | Input | Result |
| --- | --- | --- |
| `POST /reader/resources` | `{ url, title, content }` | Returns resource metadata with `201` for a new item or `200` for an existing item. Repeat saves fill missing text and preserve complete snapshots and checkpoints. |
| `GET /reader/resources/:id` | Resource UUID | Returns resource metadata and its saved text. Missing text is represented by `content: null`. |
| `GET /reader/resources/by-url?url=...` | Article URL | Returns resource metadata, including `hasContent`. |
| `PATCH /reader/resources/:id/status` | `{ status }` with `not_started`, `reading`, or `finished` | Updates the resource status and returns `{ status }`. The Library groups by this status. Changing it preserves the saved checkpoint. Opening a Read Later resource moves it to Reading, and marking a resource Finished requires an explicit status update. Progress can reach 100% while the resource stays in Reading. |
| `DELETE /reader/resources/:id` | Resource UUID | Deletes the resource and its reading history. Returns `204`. |
| `POST /reader/resources/:id/resume` | Resource UUID | Returns a new session starting from the latest ended session's checkpoint. Returns `409` if the resource already has an open session. |
| `PATCH /reader/sessions/:id/progress` | Session UUID and `{ progress, scrollOffset, pageNumber, revision, end? }` | Saves a checkpoint and returns its `progressRevision`. Send `end: true` to also end the session in the same update, including when the position is unchanged. |
| `POST /reader/sessions/:id/end` | Session UUID | Ends the session at its current checkpoint and returns it. If the session already ended, returns it unchanged. |
| `GET /library` | Optional `sort` (`newest` or `oldest`), `type` (`article` or `pdf`), and `source` (domain or `Uploaded PDF`) | Returns all matching saved Reader resources and their progress. Sort uses the save date when specified and the last-opened date by default. |

Snapshot requests have a 512 KiB JSON body limit. URL normalization removes fragments before matching. Resource responses use `Cache-Control: no-store`. Invalid input returns `400`, missing authentication returns `401`, and missing or inaccessible resources return `404`.

Existing development databases use the [database workflow](database-workflows.md) to apply Reader schema changes.
