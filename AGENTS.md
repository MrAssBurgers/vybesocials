# AGENTS

Project operating guidance for AI agents working in this repo.

## Source Of Truth
- Use `WORKLOG.md` first to understand current task state.
- If `WORKLOG.md` is stale, ask the user to refresh it before risky changes.

## Session Startup
1. Read `WORKLOG.md`.
2. Confirm branch and scope.
3. Restate active goal and immediate next step.

## Local setup
React 18 and `react-leaflet` 5 disagree on the peer range. `.npmrc` sets `legacy-peer-deps=true`, so plain `npm ci` works, including Cloudflare's `npx wrangler deploy`. Functions still install on their own:

```sh
npm ci
npm ci --prefix functions
```

`npm run dev` serves the Vite app at http://127.0.0.1:8080 (`host` and `port` are set in `vite.config.ts`). Cloud Functions run on Node 22 (`functions/package.json`). Google decommissioned the Node 20 runtime on October 30, 2026.

## Development Rules
- Keep changes focused to current scope.
- Avoid broad refactors unless requested.
- Do not modify secrets or auth config without explicit user request.
- Prefer safe, reversible migrations over destructive database actions.
- **Backend is Firebase only** — Firestore, Firebase Auth, Cloud Functions, Storage. Do not add Supabase dependencies or SQL migrations.
- DM list writes and rollbacks use exact owned profile/UID/session-epoch keys and captured operation sessions; retired operations cannot update a new account incarnation.

## Platform Scope (iOS vs Android)
Shared web bundle runs in both Despia shells. When the user says **iOS only** or **Android only**:
- Gate logic with `onlyIOS` / `onlyAndroid` / `onlyIOSAppShell` / `onlyAndroidAppShell` / `pickByOs` from `src/lib/despiaBridge.ts` (or `getRuntimeOs() === 'ios'|'android'`).
- Gate CSS with `.platform-ios` / `.platform-android` (set by `stampRuntimeOsOnDocument`).
- Mark branches with greppable comments: `// [iOS-only]` or `// [Android-only]` (CSS: `/* [iOS-only] */`).
- Do **not** change the other OS path unless asked. Native-only files: `native/android/` (Android), Apple AASA / Despia iOS config (iOS).

## Required Verification After Substantive Changes
- Run `npm run build`.
- Run `npm run test` (DM identity, avatar cache, and other foundation unit tests).
- If relevant, run `npm run lint`.
- Manually verify impacted user flow.

## Debug Scan Protocol ("do a debug")
When the user says **"do a debug"**, run the full scan (do not skip steps):

1. Read `WORKLOG.md` for current scope and known blockers.
2. Run `npm run debug` (or `node scripts/debug-scan.mjs`) — build, lint, CSS, Cloud Function reference check, Firebase probes.
3. Run `npm run build` and `npm run lint` if not already green.
4. Compare **client-invoked** function names to `functions/src/` exports (all must exist locally).
5. Probe **Firebase production** (`vybe-daaab`) — hosting, Firestore rules, sample callables (see `DEPLOY.md`).
6. Report: pass/fail table, production gaps, uncommitted local changes, and exact unblock steps using the current GitHub Actions/Firebase publishing instructions.
7. Fix safe code issues in-repo.
8. Update `WORKLOG.md` with scan date, results, and next actions.

## Publishing (user instruction, November 29, 2026)
- Send planned changes to Design Critic before coding and consider their advice. After publishing, send Design Critic the changes and verification results.
- For local updates, run necessary checks and keep changes on the working branch. For every explicit “publish” request, inspect GitHub/Firebase configuration, complete checks, commit descriptively, and fast-forward the configured production branch of `MrAssBurgers/vybesocials` (currently `main`). Never force-push.
- Keep development and previews in an isolated local checkout. Do not push production main or deploy routine updates; publish only when the user explicitly asks. A publish request authorizes the full workflow without another confirmation.
- Trigger the existing GitHub Actions Firebase Hosting deployment, monitor it to success, then verify the live production website and changed flows. Do not use Lovable for publishing.
- Deploy modified Firebase Functions, Firestore rules and indexes only as needed, with matched source and existing data preserved. Prepare updated native builds if native iOS/Android code changes.
- Never expose credentials, overwrite production data or publish a broken build.
- Update `WORKLOG.md` with changes, checks, blockers and next three tasks. Report the commit, deployment status, changes and verification limits.
