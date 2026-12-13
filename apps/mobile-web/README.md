# Cluestone app (iPhone, iPad and web)

The Expo app. Setup and everyday commands are in [docs/getting-started.md](../../docs/getting-started.md).

* Screens live in `src/app/`; Expo Router turns the folder layout into navigation. `(tabs)/` holds the tab bar screens.
* Rules come from `@cluestone/domain` and the database layout from `@cluestone/db` (both in `packages/`).
* `metro.config.js` adds the WebAssembly and header settings that `expo-sqlite` needs on the web.
* `AGENTS.md` holds Expo's own notes for AI coding assistants.
