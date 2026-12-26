# Putting the web app online

The web app is the same Expo app, exported as plain static files (`npm run build:web` makes `apps/mobile-web/dist`). Any static host works, but it must send two headers so the in-browser database works. They are already listed in `apps/mobile-web/public/_headers`, and `_redirects` sends every address to `index.html` so links and refreshes work.

## Recommended: Cloudflare (free)

Cloudflare builds straight from GitHub on every push to `main`, reads `_headers`, and has free custom domains. The repo's `wrangler.jsonc` tells it where the built site is and sends unknown paths to `index.html`.

1. Sign in at dash.cloudflare.com, then **Workers & Pages → Create application → Import an existing Git repository**, and pick `aettic/cluestone`.
2. On the "Set up your application" screen:
   - Project name: `cluestone`
   - Build command: `npm ci && npm run build:web`
   - Deploy command: `npx wrangler deploy` (the default)
   - Path: `/`
3. Under Advanced settings, add these build variables:
   - `NODE_VERSION` = `22`
   - `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`, `EXPO_PUBLIC_POWERSYNC_URL` (the production project's values; without them the site uses the development project). These are baked in at build time, so change them and redeploy together.
4. Deploy. You get a `*.workers.dev` address right away. For your own domain, open the project's **Settings → Domains & Routes** and add it.
5. In Supabase (Authentication → URL configuration) add the site address to the allowed redirect URLs, and the same in the Google and Apple sign-in settings, or sign-in will fail on the web.

Pull requests get their own preview address automatically.

## Checking a build locally

`npm run build:web && node apps/mobile-web/scripts/serve-web.mjs apps/mobile-web/dist`
