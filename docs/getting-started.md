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

Cluestone's database (PowerSync) needs native code that Expo Go doesn't include, so on the iPhone and iPad you use a **development build**: your own private copy of the Cluestone app, installed only on your devices. It works like Expo Go did. Start the development server on the Mac, open the app, and it loads the latest code and reloads when you save.

### Set up the development build (once)

You need your Apple Developer account and a free [Expo account](https://expo.dev/signup). Run everything from the `cluestone` folder unless a step says otherwise.

1. **Install EAS**, Expo's build tool:
   ```bash
   npm install --global eas-cli
   ```
2. **Sign in and connect the project to your Expo account:**
   ```bash
   cd apps/mobile-web
   eas login
   eas init
   ```
   `eas init` asks to create a project called Cluestone; say yes. It adds a project id to `app.json`. Commit that change (or paste `git diff app.json` to Claude to add it), so future builds use the same project.
3. **Register your iPhone and iPad.** Run:
   ```bash
   eas device:create
   ```
   Choose *Website*, sign in with your Apple account when asked, and open the link or QR code it shows on each device. Safari downloads a small profile: open **Settings**, tap **Profile Downloaded** near the top, and install it. Do this once per device.
4. **Turn on Developer Mode** on each device: **Settings › Privacy & Security › Developer Mode**, switch it on, and let the device restart. (The option appears once the device has a development build to run, so you may do this after step 6.)
5. **Build the app** in Expo's cloud:
   ```bash
   eas build --profile development --platform ios
   ```
   The first time, EAS asks to sign in to your Apple account and to create the certificates it needs. Answer yes to each and let it manage them. The build takes about 15 to 20 minutes; the Terminal shows a link to follow it.
6. **Install it.** When the build finishes, open the link or scan the QR code it shows with each device's camera, and tap **Install**. A Cluestone app with a development label appears on the home screen.

You only build again when a pull request says it adds or updates native code (for example a new library that talks to the iPhone directly). Everyday code changes just reload.

### Every day

1. Run `npm start` on the Mac. The iPhone and the Mac must be on the same Wi-Fi.
2. Open the Cluestone development app. It lists the Mac's development server; tap it (or scan the QR code Terminal shows with the camera).

Installing Cluestone as a real app (TestFlight, then the App Store) uses the same EAS setup with a production build; that comes with the release milestone.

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

Everything is stored on the device in SQLite, through PowerSync's database (OP-SQLite on iPhone and iPad; in the browser it runs as WebAssembly in a background worker and is kept in the browser's storage). Sync is off until you sign in, so nothing leaves the device. `packages/db` doesn't talk to PowerSync directly: `fromPowerSync` gives it the same few calls the tests use with Node's own SQLite, and `npm run test:powersync --workspace packages/db` runs all of its tests on PowerSync's database too. When the app opens it runs any new **migrations**, which are numbered steps in `packages/db/src/migrations.ts` that create or change tables. The database remembers the last step it ran.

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

### 5. Make the sign-in emails show a code

Cluestone signs you in with a code (6 or 8 digits, depending on the project) sent by email (no passwords). Supabase's emails contain a link by default, so change two of them to show the code instead. In the Supabase dashboard:

1. Open **Authentication › Email Templates** (under *Notifications* in newer dashboards).
2. Choose the **Confirm sign up** template. Set the **Subject** to `Your Cluestone code`, and replace the message body with the contents of [`supabase/templates/code-email.html`](../supabase/templates/code-email.html). Click **Save changes**.
3. Choose the **Magic link** template and do the same: the same subject and the same body.

The only part that matters is `{{ .Token }}` in the body. That's the code. Both templates are needed: Supabase sends *Confirm sign up* the first time an address signs in and *Magic link* every time after that.

Two limits to know about, both Supabase's:

* **Supabase's built-in email sender is for testing.** It only sends to addresses on your Supabase team (so your own email works, a friend's won't) and only about 2 emails an hour. Before anyone else signs in, connect an email service such as Resend; that's set up with the Apple and Google steps later.
* **A new code can be asked for once a minute.** Cluestone's *Send a new code* button waits for that.

### 6. Try signing in

1. Run `git pull`, `npm install` and `npm run web`, then open Settings.
2. In the **Sync** section, type your email and click **Send code**. The email arrives within a minute (check spam).
3. Type the code and click **Sign in**. The card changes to "Signed in as …", and stays that way after a reload.
4. In the Supabase dashboard, **Authentication › Users** now lists you.

### 7. Sync your data

Signing in also turns sync on. The first time on a device, a "Setting up sync" screen runs, and what it does depends on what the account and the device already hold:

* **A new account** (the first device you sign in on): everything on this device is sent to your account.
* **A device with no data of its own** (your second device): the account's decks and games are downloaded.
* **A device that was signed in before:** anything the account doesn't have yet is sent.
* **Both the account and this device have decks and games:** a screen lists the decks that have the same name on both (a deck called "Atraxa" here and "atraxa" in your account, say). For each one choose **Merge** (keep the account's card list, move this device's games onto it, combine notes and tags) or **Keep both**. Friends with the same name are treated as one friend, and so are their deck shortcuts and custom card tags. Settings take the account's value. Everything else on this device is added to your account, and Settings › Sync shows a short report like "12 games added, 2 decks merged".

To check it worked: after signing in on the web, open the Supabase dashboard, **Table Editor**, and look at `deck` and `game`. They list your decks and games. Then change a deck name in the app and refresh the table: the new name appears within seconds. Settings › Sync shows how it's going ("Synced 12:41 PM", "Uploading 3 changes…", or "Can't reach the sync server right now").

**Sign out** asks what to do with this device's copy: *Keep a copy here* or *Remove from this device* (for a shared iPad, say). Either way your data stays safe in the account.

The app already knows your Supabase project's address and publishable key (`apps/mobile-web/src/sync/config.ts`). They're public values, so they're kept in the code. Never share the database passwords or Supabase's *secret* key.

### 8. Set up Apple and Google sign-in

This connects the *Sign in with Apple* and *Sign in with Google* buttons. Until a company's part is done, the app simply doesn't show its button (it asks the server which ones are on). Allow about an hour. Nothing here costs money beyond the Apple Developer membership you already have.

You'll collect a few values along the way. Paste them into a note as you go:

| Value | Where it comes from | Secret? |
| --- | --- | --- |
| Apple Team ID | developer.apple.com, top right under your name | No |
| Apple Services ID (`com.aettic.cluestone.web`) | You make it in step A2 | No |
| Apple Key ID and `.p8` key file | Step A3 | **The `.p8` file is secret** |
| Google web client ID and client secret | Step G2 | **The client secret is secret** |
| Google iOS client ID | Step G3 | No |

Supabase's callback address, used several times below, is `https://ckuwnpxjzmmwdndlbbdi.supabase.co/auth/v1/callback`.

#### Apple

In [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list):

1. **A1. The app's identifier.** Under **Identifiers**, open `com.aettic.cluestone` (EAS made it with your first build). In **Capabilities**, tick **Sign in with Apple** if it isn't already, leave its *Server-to-Server Notification Endpoint* blank, and **Save**.
2. **A2. A Services ID, for the web app.** Click **+**, choose **Services IDs**, and continue. Description `Cluestone web`, identifier `com.aettic.cluestone.web`. Register it, open it again, tick **Sign in with Apple** and click **Configure**:
   * *Primary App ID:* `com.aettic.cluestone`.
   * *Domains and Subdomains:* `ckuwnpxjzmmwdndlbbdi.supabase.co`
   * *Return URLs:* the Supabase callback address above.
   * **Next**, **Done**, **Continue**, **Save**.
3. **A3. A key.** Under **Keys**, click **+**. Name it `Cluestone sign in`, tick **Sign in with Apple**, click **Configure** and choose `com.aettic.cluestone` as the primary App ID. **Save**, **Continue**, **Register**, then **Download** the `AuthKey_XXXXXXXXXX.p8` file. Apple lets you download it **only once**: put it in your password manager. The 10 characters in the file name are the **Key ID**.
4. **A4. Let Apple forward Cluestone's emails.** People who choose *Hide My Email* get a private `@privaterelay.appleid.com` address, and Apple only forwards mail to it from senders you list. Under **Services**, open **Sign in with Apple for Email Communication**, click **+** and add the domain you send codes from (`cluestoneapp.com`, once it's verified in Resend) or the sender address. Without this, those people won't receive their email codes (Apple and Google sign-in still work).
5. **A5. The web secret.** Supabase needs a "secret" made from the key for the web button. Open [Supabase's Apple guide](https://supabase.com/docs/guides/auth/social-login/auth-apple#configuration-web-oauth), scroll to the secret generator, and fill in the Team ID, the Services ID `com.aettic.cluestone.web`, the Key ID and the contents of the `.p8` file. It runs in your browser. Copy the long result. **It expires after six months**: put a reminder in your calendar to make a new one (the iPhone and iPad buttons keep working without it; only the web button stops).

#### Google

In the [Google Cloud console](https://console.cloud.google.com/):

1. **G1. A project and its sign-in screen.** Create a project called `Cluestone`. Open **Google Auth Platform** (search for it at the top) and click **Get started**: app name `Cluestone`, your email for support and contact, audience **External**. Under **Data Access**, click **Add or remove scopes**, tick `openid` (email and profile are there already), and **Update**, then **Save**. Under **Audience**, the app starts in *Testing*: add yourself and anyone else who'll try it as **Test users**. Publishing it for everyone needs a privacy policy and home page later (Milestone 7).
2. **G2. The web client.** Under **Clients**, **Create client**, type **Web application**, name `Cluestone web`. Under *Authorized JavaScript origins* add `http://localhost:8081` (and later `https://cluestoneapp.com`). Under *Authorized redirect URIs* add the Supabase callback address. **Create**, then copy the **Client ID** and **Client secret**.
3. **G3. The iOS client.** **Create client** again, type **iOS**, name `Cluestone iPhone and iPad`, bundle ID `com.aettic.cluestone`. Leave the App Store ID and Team ID blank. **Create** and copy its **Client ID**.
4. **G4. Tell the app.** Send me (or put into `apps/mobile-web/app.config.ts`) the two client IDs: the web one and the iOS one. They're public. The iPhone and iPad app needs them built in, so a new development build follows (step 10).

#### Supabase

In the Supabase dashboard, under **Authentication**:

1. **Sign In / Providers › Apple:** turn it on. *Client IDs:* `com.aettic.cluestone.web,com.aettic.cluestone` (the Services ID **first**, then the bundle ID). *Secret Key (for OAuth):* the long secret from A5. **Save**.
2. **Sign In / Providers › Google:** turn it on. *Client IDs:* the web client ID, a comma, then the iOS client ID (web **first**). *Client Secret (for OAuth):* the web client's secret. Turn on **Skip nonce check** (Google's iPhone sheet doesn't support the extra check). **Save**.
3. **Sign In / Providers**, at the top (*User Signups*): turn on **Allow manual linking**. This is what *Add another sign-in method* uses.
4. **URL Configuration:** set *Site URL* to `http://localhost:8081` for now. Under *Redirect URLs*, **Add URL** for `http://localhost:8081/**` and `cluestone://**` (later also `https://cluestoneapp.com/**`).

### 9. Turn on delete account

*Delete account* (Settings › Sync) is a small server program, a Supabase Edge Function, in `supabase/functions/delete-account`. Put it on your project from `~/workspace/cluestone`:

```sh
npx supabase db push --remote
npx supabase functions deploy delete-account --no-verify-jwt
```

The first line adds the database part (what happens to games when an account is deleted). The second uploads the function; `--no-verify-jwt` is right, because the function checks who's asking itself.

For accounts that sign in with Apple, the function also tells Apple to remove Cluestone's access, which Apple requires. It needs the key from A3, given to it as secrets (stored in Supabase, never in the repository). In the dashboard, open **Edge Functions › Secrets** and add:

* `APPLE_TEAM_ID`: your Team ID.
* `APPLE_KEY_ID`: the Key ID.
* `APPLE_PRIVATE_KEY`: the whole text of the `.p8` file, including the `-----BEGIN PRIVATE KEY-----` and `-----END PRIVATE KEY-----` lines.

Without them, deleting still works, and the app tells the person how to remove Cluestone from their Apple ID by hand.

### 10. Build again and try it

Apple's and Google's sign-in sheets are native code, so the iPhone and iPad need a new development build. Once the Google client IDs are in the app:

1. `git pull` and `npm install`, then in `apps/mobile-web`: `eas build --profile development --platform ios`. EAS turns on Sign in with Apple for the app and asks to update its provisioning profile: say yes.
2. Install the new build on the iPhone and iPad, then `npm start` as usual.
3. In Settings › Sync, **Sign in with Apple** shows Apple's sheet (Face ID), and **Sign in with Google** shows Google's.
4. Signed in, **Sign-in methods** lists how you sign in. **Add Apple** or **Add Google** attaches another one to the same account, so the same decks show up whichever you use. Your email code keeps working too, even when you signed up with Apple or Google.
5. On the web (`npm run web`), the same buttons go to Apple's or Google's page and come back to Settings signed in.
6. **Delete account** asks what to do with this device's copy. With Apple, Apple's sheet asks you to confirm first. Try it with a test account, not your real one: it can't be undone.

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
* **No sign-in email arrives:** look in spam, then check the *Confirm sign up* and *Magic link* templates both show `{{ .Token }}`. The built-in sender only emails addresses on your Supabase team and allows about 2 an hour; if the Sync card says too many codes were asked for, wait a minute.
* **`npx supabase db push --remote` says the password is wrong:** use the database password from step 1 of "Set up the sync server", not your Supabase account password. You can reset it under Project Settings › Database.
* **PowerSync's Test Connection fails:** check the username is `powersync_role` (not `postgres`) and that the password is the one from section 3.
* **The web app says it can't load `/@powersync/worker.js`:** run `npm install` again; it copies PowerSync's worker files into `apps/mobile-web/public/@powersync`.
* **The development app can't find the Mac:** check both are on the same Wi-Fi and `npm start` is running, then type the address Terminal shows (like `http://192.168.1.20:8081`) into the app's *Enter URL manually*.
* **Sign in with Google on the web says "Unsupported provider" or the button is missing:** the provider isn't turned on in Supabase (step 8, Supabase 2). The app hides buttons the server has off.
* **Google says "Error 400: redirect_uri_mismatch":** the web client's *Authorized redirect URIs* must hold the Supabase callback address exactly (step G2).
* **Apple's web page says "invalid_client":** in Supabase's Apple provider, the Services ID must come first in *Client IDs*, and the secret may have expired (it lasts six months; step A5).
* **The development app crashes right after a pull request:** that pull request probably added native code. Build again (`eas build --profile development --platform ios` in `apps/mobile-web`) and install the new build.
