# Getting Started with the App Code

This guide explains how to run Cluestone on your computer, what the pieces are, and how to check your changes. It assumes a Mac and no previous app-building experience.

## What is in the repository

```
apps/
  mobile-web/        The app itself (iPhone, iPad and web), built with Expo
    src/app/         One file per screen; the folder layout is the navigation
    src/theme/       Colors and spacing
    src/data/        Opens the on-device database
    e2e/             Smoke tests that click through the web app in a real browser
packages/
  domain/            Cluestone's rules in plain TypeScript: tracker, deck stats,
                     legality, card roles, win rates. No screens, fully tested.
  db/                The on-device SQLite database: tables, migrations, row types
docs/, database/     Design documents (what to build and why)
```

The split matters: rules live in `packages/domain`, where they are quick to test and can't be broken by a screen change. Screens in `apps/mobile-web` call those rules. The database layout lives in `packages/db`.

## One-time setup

1. **Install Node.js 22 or newer.** Node runs the tools. The simplest way on a Mac is [Homebrew](https://brew.sh): run `brew install node@22`, then check with `node --version` (it should print v22.13 or higher).
2. **Get the code.** In Terminal:
   ```bash
   git clone https://github.com/aettic/cluestone.git
   cd cluestone
   ```
3. **Install the libraries** the project uses. Run this from the `cluestone` folder; it reads `package.json` and downloads everything into `node_modules` (a few minutes the first time):
   ```bash
   npm install
   ```

Optional but helpful: [Visual Studio Code](https://code.visualstudio.com) with the Expo Tools extension, which it suggests when you open the project.

## Run the web app

```bash
npm run web
```

This starts the Expo development server and opens the app in your browser at http://localhost:8081. Leave the Terminal window open while you work. When you save a file, the browser updates by itself. Press `Ctrl + C` in Terminal to stop.

## Run it on your iPhone or iPad

1. Install **Expo Go** from the App Store.
2. Run `npm start` (instead of `npm run web`). Terminal shows a QR code.
3. Point the iPhone camera at the QR code and open it in Expo Go. The phone and the Mac must be on the same Wi-Fi.

Expo Go is for development only. Installing Cluestone as a real app (TestFlight, then the App Store) uses EAS Build with your Apple Developer account; that is set up at the end of the tracker milestone.

To use the iOS Simulator on the Mac instead, install Xcode from the Mac App Store and run `npm run ios`.

## Check your work

Run these from the `cluestone` folder. GitHub runs the same checks on every pull request (see `.github/workflows/ci.yml`), so a pull request shows a green tick when they pass.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the unit tests for the rules and the database |
| `npm run typecheck` | Checks the TypeScript types in every package |
| `npm run lint` | Looks for common mistakes in the app code |
| `npm run check` | All three of the above |
| `npm run build:web` | Builds the web app into `apps/mobile-web/dist` |
| `npm run e2e` | Opens the built web app in a test browser and clicks through it (run `build:web` first; the first time, also run `npx playwright install chromium` in `apps/mobile-web`) |

To keep the unit tests running while you edit, run `npm run test:watch --workspace packages/domain`.

## How the database works

Everything is stored on the device in SQLite (with `expo-sqlite`; in the browser it runs as WebAssembly and is kept in the browser's storage). When the app opens it runs any new **migrations**, which are numbered steps in `packages/db/src/migrations.ts` that create or change tables. The database remembers the last step it ran.

To change the database, add a new migration at the end of that list. Never edit one that has already been released, because devices that already ran it will not run it again.

Every table has a text `id` holding a UUID. That keeps the planned move to Supabase and PowerSync sync simple.

## Hosting the web app

`npm run build:web` produces a folder of static files that any static host can serve (Vercel, Netlify, Cloudflare Pages). The host must send two headers, or the database cannot start in the browser:

```
Cross-Origin-Embedder-Policy: credentialless
Cross-Origin-Opener-Policy: same-origin
```

The local test server in `apps/mobile-web/scripts/serve-web.mjs` shows the setup.

## When something goes wrong

* **Odd errors after pulling new code:** run `npm install` again, then `npx expo start --clear` in `apps/mobile-web` to clear the bundler's cache.
* **"Unsupported engine" or `node:sqlite` errors in tests:** your Node is older than 22.13. Update it.
* **The browser shows a database error:** make sure you opened the app through `npm run web` or the test server, which send the headers above.
* **Expo Go says the project is incompatible:** update Expo Go from the App Store; it supports the latest Expo SDK (this project uses SDK 58).
