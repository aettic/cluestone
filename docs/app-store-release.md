# App Store Release: Checklist and Guide

**Status:** audit written 2026-12-23 against `main` at PR 132. This is Milestone 7 of the [app build plan](app-build-plan.md). It is not legal advice; see [legal.md](legal.md) for the Wizards and Scryfall notes.

Part 1 is the audit: what is already done, what blocks a submission, and what can wait. Part 2 is a plain-language guide to the steps only Taylor can do (Apple, Supabase, EAS, App Store Connect).

## Part 1. The audit

### Already in good shape

* Apple Developer membership is active (Team ID `P6N7ZC5ZF5`), and the bundle ID `com.aettic.cluestone` exists with Sign in with Apple turned on.
* EAS project exists (`owner: cluestone`, project ID in `apps/mobile-web/app.json`), and development builds install on iPhone and iPad.
* Sign in with Apple, Google and email code all exist (PR 51). Apple requires Sign in with Apple whenever another third-party login is offered, so that rule is met. Sign-in is optional and only needed for sync, which also keeps the app within the Fan Content Policy.
* **Delete account** exists in Settings › Sync and revokes Apple tokens (App Review Guideline 5.1.1(v)).
* `ITSAppUsesNonExemptEncryption: false` is set, so Apple will not ask the export-compliance question on every upload. (Cluestone only uses the system's HTTPS, which qualifies.)
* `supportsTablet: true`, so iPad is already in. A 1024×1024 `icon.png` and an iOS `expo.icon` exist.
* No analytics, ads or crash-reporting SDKs are in `package.json`. That makes the privacy label short (see below).
* The About text in Settings shows the Fan Content disclaimer, the Scryfall credit and the Lucide license. The app is named "Cluestone", with no Magic or MTG in the name, and `docs/legal.md` keeps logos out of the icon.
* Scryfall requests send `User-Agent: Cluestone/<version>` and are spaced 550 ms apart, as Scryfall asks.
* Row-level security is on for all tables and has pgTAP tests that run in CI.

### Blockers (the App Store will reject, or the app can't work for strangers)

| # | Gap | Why it blocks | Who |
| --- | --- | --- | --- |
| B1 | **No production backend.** The app's default Supabase and PowerSync URLs are the `cluestone-dev` project (`apps/mobile-web/src/sync/config.ts`), and `eas.json` has no production environment variables. | A released app would store real people's data in your test project. The plan always called for a separate `cluestone` project. | Taylor (guide steps 1-3), then a small code/config change (see B1 note below) |
| B2 | **Pending migrations must reach the production database**: `20261222160000_opponent_deck_partner.sql` (partner column) and `20261222170000_profile_removed_at.sql`, plus the Edge Function and its Apple secrets. | The app's sync fails if the server lacks columns the app writes. | Taylor (`npx supabase db push --remote` against the production project) |
| B3 | **Privacy policy written (`apps/mobile-web/public/privacy.html`, linked from Settings) but not live yet.** Needs the web app hosted at `cluestoneapp.com` and `privacy@cluestoneapp.com` forwarding to you. Original gap: no policy page. Apple requires a public Privacy Policy URL, and the app should link to it. | Required by App Store Connect and Guideline 5.1.1(i). The draft was planned for step 6f but is not written. | Claude can draft the text; Taylor hosts it at `cluestoneapp.com/privacy` |
| B4 | **No support URL / contact.** App Store Connect requires a Support URL. | Required field. | Taylor (a simple page or email address on cluestoneapp.com) |
| B5 | **Custom email sender not set up.** Supabase's built-in sender only emails your own team and about 2 per hour. | Reviewers and every real user who chooses email sign-in will never receive a code. | Taylor (Resend + `cluestoneapp.com` DNS, guide step 4) |
| B6 | **Production Apple and Google sign-in settings are on the dev project.** The Apple secret, Services ID callback URL and Google redirect URI name the dev Supabase address. | Sign-in with Apple/Google on the production project fails until the production callback address is added. | Taylor (guide step 3) |
| B7 | **Production build never tried, and no TestFlight run.** `eas.json` has a `production` profile with `autoIncrement`, but it has never been built here. | First builds often surface signing or capability problems; Apple also needs at least one uploaded build to submit. | Taylor (guide steps 5-6) |
| B8 | **App Store listing is unwritten**: description (with the Fan Content disclaimer), keywords, category, age rating, screenshots, App Privacy answers, review notes. | Required to submit. | Taylor, using the text below |
| B9 | **Reviewer access.** Reviewers cannot receive an email code, and cannot use your Apple ID. | If review cannot get past a login wall they reject, but Cluestone works without signing in. Explain that in the review notes (guide step 8). | Taylor |

**B1 note (small code change, not done here because it needs the production project's values).** The cleanest fix is in `apps/mobile-web/eas.json`: add an `env` block to the `production` profile with `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` and `EXPO_PUBLIC_POWERSYNC_URL` (the code already reads these). The values are public, so they can live in the file. Once you have them, send them to me and I'll make the change. The same three variables, set in your web host, point the web app at production.

Also note there are two `eas.json` files. EAS reads the one in `apps/mobile-web/`, which has the `development` profile you use; the one at the repository root looks like an older copy and can be deleted when convenient.

### Should do before submitting (not strictly rejected, but likely trouble)

* **Export my data** is in the sync plan (step 6f) but not built. Apple does not require it, but it is a promise in `docs/accounts-and-sync-plan.md` and good for privacy trust. Not a blocker; schedule right after the first release.
* **Link the privacy policy and a support address inside the app** (Settings). Small change once the URLs exist. Apple expects the policy to be reachable in-app.
* **iPhone Duo-only features** (hinge module, tent slideshow, `expo-sensors`) are harmless on normal iPhones, but have not been tried on a normal iPhone or an iPad in a production build. Test the production build on both before submitting, since reviewers use a current iPhone and iPad.
* **Orientation:** `orientation` is `default`, which allows all orientations, as iPad requires. The open Duo rotation bug (see project notes) should be understood before release, because a stuck orientation looks like a crash to a reviewer.
* **Mana and set symbol licenses:** researched 2026-12-26, see [legal.md](legal.md). The bundled symbols are Scryfall's SVGs (Wizards' artwork); neither Scryfall's docs nor the code mention MTG Vectors. Not a blocker: they sit under the same fan-content footing as card images. Optional: ask Scryfall whether bundling the symbol files is fine.
* **Add usage strings only if Xcode or App Review asks.** The app uses no camera, photos, location, microphone, contacts or tracking, so no `NS…UsageDescription` strings are needed. `expo-sensors` reads motion for foil tilt; plain accelerometer/gyro data does not need a permission string on iOS. If Apple's upload check ever complains about `NSMotionUsageDescription`, add `["expo-sensors", { "motionPermission": "Cluestone uses motion to tilt card shine." }]` to the plugins list in `app.json`.
* **Docs and the Apple secret expiry.** The web Apple secret expires about 2027-06 (reminder needed). Production will have its own.
* **Free-tier sleep.** Free Supabase and PowerSync projects pause after about a week of inactivity, which would look like a broken app to a reviewer. Either open the app a few times a week during review, or move the production Supabase project to the Pro plan ($25/month) for the review period at least. This costs money, so it is your call.

### Nice to have (after the first release)

* Android, accessibility review (VoiceOver pass over tracker and decks), Export my data, invites and shared games (6e), donate link on the website (not in the app; see Guideline 3.1 note in `legal.md`), asking Wizards for written permission, a phone-friendly web landing page.

### App naming

"Cluestone" is clear of Wizards' trademarks. Do not put "Magic", "MTG", "Commander" or the planeswalker symbol in the app name or subtitle. In the description, "for Magic: The Gathering Commander players" is normal for companion apps. Suggested subtitle: "Commander deck and game tracker". Before submitting, search the App Store for "Cluestone" to be sure the name is free (App Store Connect also tells you when you reserve it).

### Draft App Privacy label answers

These are the answers if the app is as it is today (no analytics, no ads). Check them against the final code before submitting.

* **Tracking:** No. (No ads, no data brokers, no cross-app tracking.)
* **Data collected, only when the person chooses to sign in:**
  * *Contact Info › Email Address* (from email sign-in, or Apple/Google; may be Apple's private relay address). Purpose: App Functionality. Linked to the user: Yes. Used for tracking: No.
  * *User Content › Other User Content* (decks, games, notes, friends' names) synced to the account. Purpose: App Functionality. Linked to the user: Yes. Tracking: No.
  * *Identifiers › User ID* (the account ID). Purpose: App Functionality. Linked: Yes. Tracking: No.
* **Not collected:** location, contacts, photos, browsing or search history, diagnostics, usage data, purchases.
* **Without signing in,** nothing leaves the device except card searches and images, which go to Scryfall like any web request (Scryfall sees an IP address and the card search text; no account or deck data). Apple's definition of "collected" is about data sent to you or your processors, so Scryfall requests are not counted, but say so in the privacy policy.
* **Processors to name in the privacy policy:** Supabase (database and sign-in), PowerSync (sync), Resend (email codes), Apple and Google (if used to sign in), Scryfall (card data).

### Privacy policy outline (to be hosted at `cluestoneapp.com/privacy`)

What Cluestone is and who runs it (contact email); what stays on the device; what is stored if you sign in (email, decks, games, friends and notes you enter); who processes it (the list above); that nothing is sold or used for ads or tracking; how long it is kept and how to delete everything (Settings › Sync › Delete account, effective immediately; shared games are handed to the remaining players); children (the app is not directed at children under 13); changes to the policy. Claude can write the full text on request.

### Draft listing text

* **Name:** Cluestone. **Subtitle:** Commander deck and game tracker. **Category:** Primary Utilities or Entertainment (Games is a poor fit; Utilities is the safest). **Price:** Free. **Age rating:** answer the questionnaire honestly; it should come out 4+ (no violence, gambling or user-generated public content).
* **Description (first lines):** "Track your Commander decks, how they perform, and the games you play. Life and commander damage tracker, deck lists with card art, per-deck statistics, game history. Works without an account; sign in only to sync between devices."
* **Required last paragraph:** "Cluestone is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. Card data and images from Scryfall."
* **Keywords (100 characters, comma-separated, no spaces):** `commander,edh,deck,tracker,life,counter,decklist,stats,games,cards`. Avoid "Magic" and "MTG" in keywords too, to be safe.
* **Review notes:** see guide step 8.

### Screenshots needed

App Store Connect currently asks for one size for each device family and scales the rest. Check its upload page for the exact pixel sizes, which change with new devices; at the time of writing they are the **6.9-inch iPhone** (1320×2868) and **13-inch iPad** (2064×2752) sets, 3 to 10 images each. Suggested set: deck page with card art, decks list, life tracker (4 players), game result bar, statistics, a deck's game history. Use the iOS Simulator in a production-like build (`development-simulator` profile exists) or a real device; avoid showing a real account's email. Apple also accepts a short app preview video (optional). Light-mode and dark-mode shots are optional.

---

## Part 2. Step-by-step guide for the parts only you can do

Allow a weekend. Do the steps in order. Nothing costs money except an optional Supabase Pro plan (see above). Everything below uses sites you already have accounts on.

### Step 1. Create the production Supabase project

1. In Supabase, click **New project**. Name it `cluestone` (the dev one is `cluestone-dev`). Generate a database password and save it in your password manager as "Supabase cluestone (production) database". Pick the region closest to your players.
2. Copy the project reference from the address bar.
3. In Terminal, from your `cluestone` folder after `git pull`:
   ```sh
   npx supabase link --project-ref <production reference>
   npx supabase db push --remote
   ```
   Confirm with `y`. This runs all seven migrations, including the partner column and `removed_at`. *Check:* Table Editor shows the tables with no "RLS disabled" warnings.
4. Run the PowerSync role SQL from [getting-started.md](getting-started.md#3-give-powersync-its-own-database-login) in the production project's SQL Editor with a **new** password.
5. Copy the project URL and the publishable key (Settings › API Keys) into a note.

### Step 2. Create the production PowerSync instance

In the PowerSync dashboard, open your `Cluestone` project and select the **Production** instance (PowerSync already made one). Repeat [getting-started.md step 4](getting-started.md#4-create-the-powersync-instance) for it, pointing at the production Supabase project, and deploy `powersync/sync-config.yaml`. Copy the instance URL into your note. *Check:* Health shows connected and replicating.

### Step 3. Repeat sign-in setup on the production project

In production Supabase, do everything from [getting-started.md steps 5, 8 (Supabase part) and 9](getting-started.md#5-make-the-sign-in-emails-show-a-code):

* Email templates showing the code (Confirm sign up and Magic link). **Do step 4 first**, since templates need custom SMTP turned on.
* Authentication › Providers: Apple (client IDs `com.aettic.cluestone.web,com.aettic.cluestone`; the secret from Apple's key, regenerated in Firefox if Safari fails), Google (same client IDs and secret as dev), and **Allow manual linking**.
* URL Configuration: Site URL `https://cluestoneapp.com`; redirect URLs `https://cluestoneapp.com/**` and `cluestone://**`.
* In the Apple developer site, edit the Services ID `com.aettic.cluestone.web` and add the **production** Supabase address as a domain and its `/auth/v1/callback` as a return URL (keep the dev ones). In Google Cloud, add the production callback to the web client's redirect URIs.
* Deploy the delete-account function and set its three Apple secrets:
  ```sh
  npx supabase functions deploy delete-account --no-verify-jwt
  ```

### Step 4. Email sending from cluestoneapp.com (Resend), then the code email

Do this **before** the email templates in step 3: Supabase only lets you edit the templates after custom SMTP is on.

1. Create a free Resend account, **Domains › Add domain** `cluestoneapp.com`. Resend lists a few DNS records; add them where you registered the domain and click **Verify** (can take up to an hour).
2. In Resend, **API Keys › Create API Key** with *Sending access* for that domain. Copy it right away; Resend shows it once.
3. In the Supabase project, open **Authentication › Notifications › Email** (older dashboards: **Authentication › Emails › SMTP Settings**) and turn on **Enable custom SMTP**:
   * **Sender email:** `noreply@cluestoneapp.com` (any address on the verified domain)
   * **Sender name:** `Cluestone`
   * **Host:** `smtp.resend.com`
   * **Port:** `465`
   * **Username:** `resend`
   * **Password:** the Resend API key
   Click **Save**. Supabase may then raise its sending limit; the default under custom SMTP is low (about 30 emails an hour), and you can raise it under **Authentication › Rate Limits**.
4. Now the templates tab is editable. Open **Confirm sign up**, set the Subject to `Your Cluestone code`, and replace the body with the contents of [`supabase/templates/code-email.html`](../supabase/templates/code-email.html). Do the same for **Magic link**. The only essential part is `{{ .Token }}` in the body, which is the code; if it is missing, people get a link instead and the app has no box for it. Also check **Authentication › Sign In / Providers › Email** has *Confirm email* on and the code length shows as 6 (or 8; the app accepts either).
5. Repeat steps 3 and 4 in the dev project too if you want to test with other addresses.
6. In Apple's **Sign in with Apple for Email Communication**, add `cluestoneapp.com` so people using Hide My Email get their codes.
7. *Check:* sign in with an email that is not yours and make sure the code arrives in the inbox, not spam. If it doesn't arrive, look at Resend's **Emails** log: it shows whether Resend accepted or rejected it.

### Step 5. Tell the production build where production is

Send me the three public values from steps 1-2 (Supabase URL, publishable key, PowerSync URL) and I'll put them in the `production` profile of `apps/mobile-web/eas.json` in a small PR. Don't send database passwords or secret keys.

### Step 6. Build, upload, and try it on TestFlight

1. In `apps/mobile-web`: `eas build --profile production --platform ios`. Let EAS manage credentials (it already has them). If it fails syncing capabilities, retry with `EXPO_NO_CAPABILITY_SYNC=1` in front.
2. When it finishes: `eas submit --profile production --platform ios`. This uploads to App Store Connect. (If asked, create an app record first, below.)
3. In [App Store Connect](https://appstoreconnect.apple.com), **My Apps › + › New App**: platform iOS, name Cluestone, language English, bundle ID `com.aettic.cluestone`, SKU `cluestone`.
4. After processing (10-30 minutes), open the app's **TestFlight** tab. Add yourself under **Internal Testing** (a group of App Store Connect users, no review needed). Install via the TestFlight app on your iPhone, iPad **and** if possible a normal non-Duo iPhone.
5. Test: no-account use, email sign-in, Apple and Google sign-in, sync between devices, delete account (with a throwaway account), sign out, airplane mode, rotating on iPad.
6. Optional: invite your play group as **External Testers**. The first build needs a short Beta App Review, usually a day.

### Step 7. Host the privacy policy and support page

Host two simple pages on `cluestoneapp.com`: `/privacy` and `/support` (just a contact email is acceptable). Tell me when they are live and I'll add the links to Settings. Also deploy the web app there (see "Hosting the web app" in getting-started.md), with the production variables.

### Step 8. Fill in App Store Connect

In the app's page, **iOS App › 1.0 Prepare for Submission**:

1. **Screenshots:** upload the iPhone 6.9" and iPad 13" sets.
2. **Description, keywords, subtitle:** use the drafts above. **Support URL**, **Marketing URL** (optional), **Privacy Policy URL** (`cluestoneapp.com/privacy`).
3. **App Privacy** (left menu): enter the answers above, then **Publish**.
4. **Age Rating:** fill the questionnaire; expect 4+.
5. **Pricing and Availability:** Free, all countries (or the ones you want).
6. **Build:** choose the TestFlight build you tested.
7. **App Review Information:** contact details, and these notes:
   > Cluestone is a free deck and game tracker. No account is needed: all features work without signing in, so please use it signed out. Signing in (Settings › Sync) is optional and only turns on syncing between a person's own devices, using Sign in with Apple, Google or an emailed code. Account deletion is in Settings › Sync › Delete account. The app is unofficial fan content for Commander players and shows card data and images from Scryfall (permitted for free apps). It is free and has no ads or purchases.
   Leave the demo account fields blank and tick off "Sign-in required" only if the form insists; an email-code account cannot be given to a reviewer.
8. **Export compliance** and **content rights:** the app uses only standard HTTPS (already declared); for content rights answer that you have the rights you need or that third-party content is used under their terms (Scryfall, Wizards Fan Content Policy).
9. Click **Add for Review**, then **Submit to App Review**. Review usually takes one to three days. If rejected, the message names the guideline; paste it to me and we'll fix it.

### Step 9. After approval

Choose "Release this version manually" or automatically when submitting. Afterwards: set a calendar reminder for the Apple web-secret expiry (six months after you made it), watch for free-plan sleep, and add updates via `eas build` then `eas submit` (the build number goes up on its own; bump `version` in `app.json` for each new release you submit).

---

## Master checklist

**Backend**
- [ ] Production Supabase project created, 7 migrations pushed
- [ ] Production PowerSync instance connected, sync streams deployed
- [ ] Email templates, providers, URL configuration set on production
- [ ] Apple Services ID and Google redirect URIs include the production callback
- [ ] `delete-account` deployed to production with Apple secrets
- [ ] Resend verified for `cluestoneapp.com`, custom SMTP on, test email from another address arrives
- [ ] Apple "email communication" domain added

**App**
- [ ] Production values added to `eas.json` (Claude, once sent)
- [ ] Privacy policy and support pages live; links added in Settings
- [ ] Production build runs on iPhone, iPad and a non-Duo iPhone
- [ ] Mana and set symbol licenses confirmed
- [ ] Duo rotation bug understood

**App Store Connect**
- [ ] App record created, name free
- [ ] TestFlight internal test passed (and optional external testers)
- [ ] Screenshots (iPhone 6.9", iPad 13")
- [ ] Description with Fan Content disclaimer, keywords, subtitle, category
- [ ] Privacy policy URL, support URL
- [ ] App Privacy answers published
- [ ] Age rating, pricing (free), review notes
- [ ] Submitted for review
