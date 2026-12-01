# Saved article Reader API

The Reader displays plain text stored on a URL-backed Reader resource. Clients should render the text as text and can use blank lines as paragraph breaks. Requests require the existing Bearer access token. The API scopes resources, sessions, and any legacy article lookups to the authenticated user.

| Request | Body | Result |
| --- | --- | --- |
| `POST /api/reader/resources/resolve` | `{ url, title, content }` | Creates a resource with the supplied snapshot or resolves the existing resource. Returns `201` for a new resource and `200` for an existing resource. Existing snapshots are preserved. |
| `POST /api/reader/resources/resolve` | `{ url }` | Resolves an existing resource with text or imports an owned legacy article with saved text. |
| `POST /api/reader/sessions` | `{ resourceId }` | Opens or resumes a reading session and returns its checkpoint plus `resource: { id, title, sourceDomain, content }`. Legacy Library article IDs are accepted for import. |
| `GET /api/reader/sessions/:id` | | Returns the checkpoint and resource for the session. |
| `PATCH /api/reader/sessions/:id/progress` | `{ progress, scrollOffset, revision }` | Updates and returns the checkpoint. Progress is an integer from 0 to 100. The scroll offset is a nonnegative integer or null. Send the revision from the latest checkpoint. |
| `DELETE /api/reader/sessions/:id` | | Ends the session and returns `204`. The most recent checkpoint is available on the next visit. |

Snapshot requests have a 512 KiB JSON body limit. URL fragments are removed before matching. Errors use `{ error: { message, code? } }`. Malformed requests return `400`, unauthenticated requests return `401`, and unknown or inaccessible records return `404`. An item with no saved text returns `409` with code `article_content_not_saved`. A stale progress revision also returns `409`. Each request has a server-generated `X-Request-Id` for correlation.

The current extension can create URL-only saves. To exercise the Reader with this version of the API, submit a snapshot to the resolve endpoint or open a legacy article that has saved text.

Existing development databases need a local Drizzle migration for `reader_resources.content`. Follow the [database workflow](database-workflows.md).
