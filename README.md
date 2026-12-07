# Quiescent

## What Quiescent is

Quiescent is an extension plus a web app that helps you effortlessly save, manage, and keep track of your reading sources, which can improve your reading discipline and concentration.

Pictures:
![Library view by status](readme-images/library-by-status.png)
![Library view by folder](readme-images/library-by-folder.png)
![Reading view](readme-images/reading-view.png)

## The problem it solves

People who try to learn new things in their free time get discouraged and distracted by unfiltered learning sources, inconsistent habit, and a fragmented reading space.

We help them:

- Quickly save and categorize reading sources in a digital library
- Automatically track the reading progress through the web app's built-in reading view
- Highlight and take quick notes while reading

## Why did we build this?
We're a group of college students who got tired of unintentional information consumption: purposeless scrolling & news reading; therefore, we decided to build a tool to solve this problem for not only us but also other people who want to spend their free time more wisely.

## Features
- Quick URL saves with extension installed
- Digital library that shows all sources' progress and categorized folders
- Full-screen reading view with highlights and notes supported
- Account & Sync between extension & web app

In-progress features: AI assistant in the reading view, Manual Upload for .pdf and .epub files, Weekly recap/reminder, Quiz.

## Known issue
Tracking bar will track the latest scroll point, so if users have the habit of scroll up/scroll down when they finish a reading session, it will affect their progress.

## Where to find the most important parts of the project

### In this repo

| Path | What it is |
|---|---|
| `apps/extension/` | Chrome extension: saving pages, Read now / Later |
| `apps/web/ui/` | Web app interface: library, focused reader, Q panel (in development) |
| `apps/web/api/` | Server and database (Drizzle ORM + Neon PostgreSQL) |
| `docs/` | Team conventions (PR and branch naming) |
| `.github/` | Automated checks on GitHub |
| `Makefile` | Command shortcuts (`make install`, `make build`, `make test`) |

### Outside the repo

MVP PRD: https://docs.google.com/document/d/13Hx0XqjFG1XhwYFYgr-cLnXAVKiP9-_Hvx-ECPETC3M

## Installation

### Prerequisites

- [Git](https://git-scm.com/downloads)
- [Node.js](https://nodejs.org/), current LTS version (includes `npm`)
- [Google Chrome](https://www.google.com/chrome/)
- pnpm, the package manager this project uses:

  ```bash
  npm install -g pnpm
  ```

  If npm warns that pnpm "has install scripts not yet covered by allowScripts," you can ignore it.

- make, which runs the project's command shortcuts:
  - Windows: install [Chocolatey](https://chocolatey.org/install), then run `choco install make` in a terminal opened as Administrator.
  - Mac: run `xcode-select --install`.

After installing, close the terminal and open a new one. Then check:

```bash
git --version
node --version
pnpm --version
make --version
```

### 1. Clone the repository

Run this from the folder where you want the project to live (e.g. `C:\dev`). Git creates the `quiescent` folder for you.

```bash
git clone https://github.com/quiescent-app/quiescent.git
cd quiescent
```

### 2. Install dependencies

```bash
make install
```

This can take a few minutes the first time. Warnings about slow download speed are harmless.

### 3. Build

```bash
make build
```

This builds the API, the extension, and the web app. The extension's build lands in `apps/extension/dist`.

### 4. Load the extension in Chrome

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `apps/extension/dist` folder.

After you rebuild, click the reload icon on the extension's card in `chrome://extensions`.

### 5. Run the web app

```bash
pnpm --filter ./apps/web/ui dev
```

Open the address it prints (usually `http://localhost:5173`). Press `Ctrl+C` in the terminal to stop it.

This web app is still early in development. To see the intended experience, use the live prototype (https://quiescenttest.netlify.app/).

### Troubleshooting

- **`'pnpm'` or `'make'` is not recognized**: close the terminal, open a new one, and try again.
- **Chrome says "Manifest file is missing or unreadable"**: select `apps/extension/dist`, not `apps/extension`.
- **Database setup**: the steps under "Local setup" below are for API development. You don't need them to run the steps above.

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

API database tests apply the committed migrations to a fresh, embedded PGlite
database, so `make test` does not require Neon credentials. The live Neon
health query runs only when `DATABASE_URL` is configured.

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
base URL, including any path prefix such as `/api`. Set the extension's
`VITE_WEB_BASE_URL` and the API's `WEB_ORIGIN` to the web app origin. Build and
load the extension before using its sign-in button, which opens `/login` with
the extension ID.

After signing in or creating an account, the web app obtains a separate
extension session from `/auth/extension-session` and sends it to the extension.
The extension accepts messages only from the configured web origin and stores
its tokens in trusted Chrome storage. It refreshes its own session and sends
an access token with `GET /reader/resources/by-url` to check whether the active
page has a saved snapshot and `POST /reader/resources` to save the article HTML
extracted by Mozilla Readability.
