# Chrome Extension

This folder contains the Chrome extension client for the project.

## Automatic sign-in on localhost

From the repo root, build a local extension without changing release settings.

```sh
VITE_API_BASE_URL=http://localhost:3000 VITE_WEB_BASE_URL=http://localhost:5173 make build-extension
```

Load `apps/extension/dist` unpacked in `chrome://extensions`. Set
`CHROME_EXTENSION_ID` in `apps/web/api/.env` to the ID Chrome shows for that
build and restart the API. Use the same Chrome profile for the website and
extension. Leave this setting empty to disable automatic sign-in.

Try signing in before installation, then closing the web tab and installing
the extension. In a fresh profile, try installing first and signing in on the
website afterwards. In each case the article popup should show the account
without a second login. An existing extension session stays independent of
website logout and account changes.

## Tech stack

- React
- TypeScript
- Vite
- Chrome Extension Manifest V3
- pnpm

## Project structure

```text
apps/extension/
├── public/
│   └── manifest.json
│
├── src/
│   ├── background/
│   │   └── index.ts
│   │
│   ├── content/
│   │   └── index.ts
│   │
│   └── popup/
│       ├── App.tsx
│       └── main.tsx
│
├── popup.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```
