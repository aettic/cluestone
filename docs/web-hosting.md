# Putting the web app online

The web app is the same Expo app, exported as plain static files (`npm run build:web` makes `apps/mobile-web/dist`). Any static host works, but it must send two headers so the in-browser database works. They are already listed in `apps/mobile-web/public/_headers`, and `_redirects` sends every address to `index.html` so links and refreshes work.

## Recommended: Cloudflare Pages (free)

Cloudflare Pages reads `_headers` and `_redirects` as they are, builds straight from GitHub on every push to `main`, and has free custom domains.

1. Sign in at dash.cloudflare.com, then **Workers & Pages → Create → Pages → Connect to Git**, and pick `aettic/cluestone`.
2. Build settings:
   - Production branch: `main`
   - Build command: `npm ci && npm run build:web`
   - Build output directory: `apps/mobile-web/dist`
   - Environment variable `NODE_VERSION` = `22`
3. Add these environment variables only when production Supabase and PowerSync exist (see `docs/app-store-release.md`). Without them the site uses the development project:
   `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`, `EXPO_PUBLIC_POWERSYNC_URL`.
4. Save and deploy. You get a `*.pages.dev` address right away. To use your own domain, open the project's **Custom domains** tab and add it.
5. In Supabase (Authentication → URL configuration) add the site address to the allowed redirect URLs, and the same in the Google and Apple sign-in settings, or sign-in will fail on the web.

Pull requests get their own preview address automatically.

## Checking a build locally

`npm run build:web && node apps/mobile-web/scripts/serve-web.mjs apps/mobile-web/dist`
