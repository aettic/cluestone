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
supabase/
  migrations/        The server database for sync: tables and security rules
  tests/database/    Tests that try to break the security rules
powersync/
  sync-config.yaml   Which server rows go to which signed-in device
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
| `npm run db:start`, then `npm run db:test` | Starts a private copy of the server database on your Mac and runs the security rule tests (needs [Docker Desktop](https://www.docker.com/products/docker-desktop/) running; optional, since GitHub runs them too). `npm run db:stop` stops it. |
| `npm run check:sync-config` | Checks `powersync/sync-config.yaml` against that local database |

To keep the unit tests running while you edit, run `npm run test:watch --workspace packages/domain`.

## How the database works

Everything is stored on the device in SQLite (with `expo-sqlite`; in the browser it runs as WebAssembly and is kept in the browser's storage). When the app opens it runs any new **migrations**, which are numbered steps in `packages/db/src/migrations.ts` that create or change tables. The database remembers the last step it ran.

To change the database, add a new migration at the end of that list. Never edit one that has already been released, because devices that already ran it will not run it again.

Every table has a text `id` holding a UUID. That keeps the planned move to Supabase and PowerSync sync simple.

## The sync server

Sync is optional, and the app works fully without it. When someone signs in, two online services keep their data in step across devices (the full plan is in [accounts-and-sync-plan.md](accounts-and-sync-plan.md)):

* **Supabase** holds the accounts (who you are) and a server copy of the database (Postgres). **Security rules** on every table decide which rows each account may read or change, so nobody can see someone else's decks, even with a tampered app. The tables and rules are in `supabase/migrations/`, numbered by date like the app's migrations. The tests in `supabase/tests/database/` sign in as the wrong person and check that they're refused.
* **PowerSync** watches the Supabase database and sends each signed-in device its own rows. `powersync/sync-config.yaml` says which rows those are.

Secret keys and passwords never go in the repository. They stay in the Supabase and PowerSync dashboards and in your password manager.

## Set up the sync server

You do this once. It takes about half an hour, and nothing here costs money: both services have free plans. Keep a password manager open, since you'll make two passwords.

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com) and sign up (signing in with GitHub is easiest).
2. Click **New project**. Pick your organization, then:
   * **Name:** `cluestone-dev`. This one is for building and testing. A separate `cluestone` project comes later for the real release, so testing never touches real data.
   * **Database password:** click **Generate a password**, then save it in your password manager as "Supabase cluestone-dev database".
   * **Region:** the one closest to you.
3. Click **Create new project** and wait a minute or two while it starts.
4. Find the project's **reference**: it's the string of letters in the browser's address bar after `/project/`, such as `abcdefghijklmnop`. You'll need it next.

### 2. Put Cluestone's tables into it

This copies the tables and security rules from `supabase/migrations/` into your project. In Terminal, from the `cluestone` folder (after `npm install`):

```bash
npx supabase login
npx supabase link --project-ref <your project reference>
npx supabase db push --remote
```

* `login` opens the browser to let the command line use your Supabase account.
* `link` connects this folder to the project. It asks for the database password from step 1.
* `db push --remote` lists the migrations it's about to run and asks you to confirm. Type `y`. Always include `--remote`: without it, the command looks for a copy of the database on your Mac (the one `npm run db:start` makes) and fails with "connection refused" when there isn't one.

**Check it worked:** in the Supabase dashboard, open **Table Editor**. You should see 14 tables, such as `deck`, `game` and `profile`, and none of them should show an "RLS disabled" or "Unrestricted" warning.

Later, whenever a pull request adds a file to `supabase/migrations/`, run `npx supabase db push --remote` again after merging it. It only runs the new files.

### 3. Give PowerSync its own database login

PowerSync reads the database with a login of its own that can only read. In the Supabase dashboard, open **SQL Editor**, click **New query**, and paste this. First make up a new long password (your password manager can generate one; save it as "Supabase powersync_role"), and put it between the quotes in the first line:

```sql
create role powersync_role with replication bypassrls login password 'paste-the-new-password-here';
grant select on all tables in schema public to powersync_role;
alter default privileges in schema public grant select on tables to powersync_role;
```

Click **Run**. It should say "Success. No rows returned". (If you ever need to change that password: `alter role powersync_role with password '...';`.)

### 4. Create the PowerSync instance

1. Go to the [PowerSync dashboard](https://dashboard.powersync.com) and sign up.
2. Create a project named `Cluestone`. PowerSync makes two instances in it, *Development* and *Production*. Select **Development**.
3. **Connect it to Supabase.** PowerSync's dashboard also offers a *Set Up with Supabase* button; skip it, because the steps above already did its work.
   1. In the Supabase dashboard, click **Connect** at the top, choose **Direct**, keep **Direct connection**, and copy the connection string (it contains `[YOUR-PASSWORD]`; that's fine).
   2. In the PowerSync dashboard, open **Database Connection**, choose the **Postgres** tab, and paste it into **URI**. The other fields fill themselves in.
   3. Change **Username** to `powersync_role` and **Password** to the password from section 3. Leave **SSL Mode** on `verify-full`.
   4. Click **Test Connection**. When it passes, click **Save Connection**. PowerSync takes a minute or two to set itself up.
4. **Let it trust Supabase sign-ins.** Open **Client Auth**, select **Use Supabase Auth**, and leave the JWT secret field empty (new Supabase projects don't need it). Click **Save and Deploy**.
5. **Tell it which rows go where.** Open **Sync Streams**, replace everything in the editor with the contents of [`powersync/sync-config.yaml`](../powersync/sync-config.yaml), click **Validate**, then **Deploy**.

**Check it worked:** the instance's **Health** view should show the database as connected and replicating, with no errors.

Whenever a pull request changes `powersync/sync-config.yaml`, paste it in and deploy again after merging.

### 5. What to send back

Nothing secret is needed. When the app starts talking to the server (step 6b and 6c), it needs three public values, which go in a settings file that isn't committed:

* the Supabase **Project URL** and **Publishable key** (Supabase › Project Settings › API Keys), and
* the PowerSync **instance URL**, shown for the Development instance in the PowerSync dashboard.

Never share the database passwords or Supabase's *secret* key.

### Good to know

* **Free projects fall asleep** after about a week with no activity, on both services. Nothing is lost: open the dashboard and click **Resume** (Supabase) or **Restart** (PowerSync).
* **Using the dashboards directly:** Supabase's Table Editor shows the server copy of the data, which is handy for checking that sync worked. Editing rows there skips the app's checks, so treat it as read-only.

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
* **`npx supabase db push` says "failed to connect" to `127.0.0.1`:** add `--remote`, so it goes to your Supabase project instead of a local copy.
* **`npx supabase db push --remote` says the password is wrong:** use the database password from step 1 of "Set up the sync server", not your Supabase account password. You can reset it under Project Settings › Database.
* **PowerSync's Test Connection fails:** check the username is `powersync_role` (not `postgres`) and that the password is the one from section 3.
* **Expo Go says the project is incompatible:** update Expo Go from the App Store; it supports the latest Expo SDK (this project uses SDK 58).
