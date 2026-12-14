# Cluestone app (iPhone, iPad and web)

The Expo app. Setup and everyday commands are in [docs/getting-started.md](../../docs/getting-started.md).

* Screens live in `src/app/`; Expo Router turns the folder layout into navigation. `(tabs)/` holds the tab bar screens.
* Rules come from `@cluestone/domain` and the database layout from `@cluestone/db` (both in `packages/`).
* The database is PowerSync's SQLite: `src/data/database.tsx` opens it (with `open-powersync.ts` for iPhone and iPad and `open-powersync.web.ts` for the browser), runs the migrations, and shares it through `useDatabase()`. On first start in the browser it copies data over from the older expo-sqlite database, if the browser has one (`src/data/legacy-database.web.ts`; `legacy-database.ts` does nothing on iPhone and iPad). A `DatabaseErrorBoundary` shows a readable message if the database cannot open.
* `metro.config.js` adds the WebAssembly and header settings the database needs on the web, and picks the right PowerSync package for each platform. PowerSync's web worker is copied into `public/@powersync` on `npm install`.
* `eas.json` holds the EAS build profiles; `development` is the private development build for your own devices.
* `AGENTS.md` holds Expo's own notes for AI coding assistants.
