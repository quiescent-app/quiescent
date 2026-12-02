# Saved article Reader API

The Reader stores plain text or sanitized article HTML on URL-backed resources. Requests require a Bearer token, and all resource lookups are scoped to the signed-in user.

| Request | Input | Result |
| --- | --- | --- |
| `POST /reader/resources` | `{ url, title, content, contentFormat? }` | Returns resource metadata with `201` for a new item or `200` for an existing item. Repeat saves fill missing content and preserve complete snapshots and checkpoints. |
| `GET /reader/resources/:id` | Resource UUID | Returns resource metadata, saved `content`, and `contentFormat`. Missing content is represented by `content: null`. |
| `GET /reader/resources/by-url?url=...` | Article URL | Returns resource metadata, including `hasContent`. |
| `PATCH /reader/resources/:id/status` | `{ status }` with `not_started`, `reading`, or `finished` | Updates the resource status and returns `{ status }`. The Library groups by this status. Changing it preserves the saved checkpoint. Opening a Read Later resource moves it to Reading. Finishing an article requires an explicit status update, and progress can reach 100% while the item stays in Reading. |
| `DELETE /reader/resources/:id` | Resource UUID | Deletes the resource and its reading history. Returns `204`. |
| `POST /reader/resources/:id/resume` | Resource UUID and optional `{ replaceSessionId }` | Returns a new session at the last saved checkpoint. An existing open visit returns `409` with `error.openSessionId`. Pass that ID as `replaceSessionId` to end that visit and resume from its checkpoint. |
| `PATCH /reader/sessions/:id/progress` | Session UUID and `{ progress, scrollOffset, pageNumber, revision, end? }` | Saves a checkpoint and returns its `progressRevision`. Send `end: true` to also end the session in the same update, including when the position is unchanged. |
| `GET /library` | Optional `sort` (`newest` or `oldest`), `type` (`article` or `pdf`), and `source` (domain or `Uploaded PDF`) | Returns all matching saved Reader resources and their progress. Sort uses the save date when specified and the last-opened date by default. |

Omitting `contentFormat` defaults to `text`, which also applies to existing
snapshots. Use `html` for extracted article markup containing readable text.
The Reader loads images from their publisher URLs.

Snapshot requests have a 512 KiB JSON body limit, including the serialized
article and metadata. An oversized request returns `413`. URL normalization removes fragments before matching. Resource responses use `Cache-Control: no-store`. Invalid input returns `400`, missing authentication returns `401`, and missing or inaccessible resources return `404`.

Existing development databases use the [database workflow](database-workflows.md) to apply Reader schema changes.
