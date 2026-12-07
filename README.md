# Quiescent

## Local setup

Install the workspace dependencies:

```bash
make install
```

The API uses Drizzle ORM with a Neon PostgreSQL database. Create the local
environment file from the committed example:

```bash
cp apps/web/api/.env.example apps/web/api/.env
```

Then replace the
example `DATABASE_URL` in `apps/web/api/.env` with the Neon connection string.
Set `JWT_SECRET` to a random secret containing at least 32 bytes.
Apply the committed migrations:

```bash
make db-migrate
```

Start the web UI and API together from the repository root:

```bash
make dev
```

The UI runs through Vite with hot module replacement, and the API restarts when
its source files change. The API uses the optional `PORT` setting (default
`3000`).

Environment files and database credentials are ignored by Git. Never expose
`DATABASE_URL` to the web or extension clients.

## Development commands

Deployment setup: [staging](docs/netlify-staging.md) and [production with Cloudflare DNS](docs/netlify-production.md).

Run the repository checks with:

```bash
make lint
make test
make build
```

Additional commands:

```bash
make format
```

After making changes to the database schema, generate a migration with a
short, descriptive name, then apply it to the configured database:

```bash
make db-generate NAME=change-name
make db-migrate
```

API model tests load an exported schema into fresh, embedded PGlite databases.
The normal API test command also includes a live Neon health query and requires
a configured database connection. See [database workflows](docs/database-workflows.md)
for isolated checks without Neon access and for the separate migration workflow.

## Authentication API

The API exposes `POST /auth/sign-up` and `POST /auth/login`. Both accept JSON
with `email` and `password` and return a safe user record and access token.
The rotating refresh token is returned only as an HttpOnly cookie. Sign-up
responds with `201`; login responds with `200`.

```bash
curl -c quiescent-cookies.txt -X POST http://localhost:3000/auth/sign-up \
  -H 'content-type: application/json' \
  -d '{"email":"reader@example.com","password":"a-long-password"}'

curl -c quiescent-cookies.txt -X POST http://localhost:3000/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"reader@example.com","password":"a-long-password"}'
```

Refresh tokens are renewed with `POST /auth/refresh`; the browser sends the
HttpOnly cookie automatically and receives the rotated cookie. The request must
include the configured web `Origin`. `POST /auth/logout` uses the same cookie
and origin check, clears the cookie, and responds with `204` after revoking the
token family. Set `WEB_ORIGIN` to the exact web app origin; development defaults
to `http://localhost:5173`.

```bash
curl -X POST http://localhost:3000/auth/refresh \
  -H 'Origin: http://localhost:5173' \
  -b quiescent-cookies.txt -c quiescent-cookies.txt

curl -X POST http://localhost:3000/auth/logout \
  -H 'Origin: http://localhost:5173' \
  -b quiescent-cookies.txt -c quiescent-cookies.txt
```

Errors use `{ "error": { "message": "..." } }`. Invalid input returns `400`,
invalid credentials or refresh tokens return `401`, duplicate email returns
`409`, an oversized body returns `413`, unsupported request encoding returns
`415`, unknown routes return `404`, and unexpected server errors return a
generic `500` response.
## Web sign-in and extension connection

Set `VITE_API_BASE_URL` in the web and extension `.env` files to the API
origin. Set the extension's `VITE_WEB_BASE_URL` and the API's `WEB_ORIGIN` to
the web app origin. Build and load the extension before using its sign-in
button, which opens `/login` with the extension ID.

After signing in or creating an account, the web app obtains a separate
extension session from `/auth/extension-session` and sends it to the extension.
The extension accepts messages only from the configured web origin and stores
its tokens in trusted Chrome storage. It refreshes its own session and sends
an access token with `GET /reader/resources/by-url` to check whether the active
page has a saved snapshot and `POST /reader/resources` to save the article HTML
extracted by Mozilla Readability.
