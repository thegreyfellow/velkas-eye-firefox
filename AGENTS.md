# AGENTS.md

## Behavior

- Talk less as much as possible, without leaving out any key information
- Always prove your statements with verifiable data or command outputs, unless already done before
- Skip unnecessary changes or imporvements, unless asked to
- Always commit with a standard commit message and a extensive description of changes

## Commands

- **Install:** `bun install`
- **Build:** `bun run dist` (compiles `src/` → `dist/` via `tsc`, then copies `manifest.json`, `popup.html`, `popup.css`)
- **Test:** `bun run test` (Vitest, all tests)
- **Watch tests:** `bun run test:watch`
- **Coverage:** `bun run test:coverage` (covers `src/background/**/*.ts` and `src/types/messages.ts`)

## Build & Import Quirks

- **No bundler.** Build is `tsc` only (`ESNext` modules). Output in `dist/` is loaded directly by Firefox as a temporary add-on via `about:debugging`.
- **Import paths must use `.js` extensions** (e.g. `import { foo } from './bar.js'`) because Firefox resolves native ES modules from compiled output. This is a runtime requirement, not a TypeScript convention — `tsc` does not rewrite import extensions.
- `tsconfig.json` uses `"moduleResolution": "bundler"` despite no bundler being present — the `.js` import convention compensates for this.

## Architecture

Firefox MV3 extension. Zero runtime dependencies. Vanilla TypeScript.

- **No content scripts.** All page fetching happens in the background script, which bypasses CORS via `host_permissions: *://*/*`.
- `src/background/` — message router, fetcher (YouTube transcripts + generic web), prompt builder, session store, API bridge
- `src/popup/` — chat UI (vanilla HTML/CSS/TS, no framework)
- `src/types/messages.ts` — shared TypeScript interfaces
- `src/types/browser.d.ts` — minimal browser API types (no `@types/webextension` dependency)

## Testing

- Vitest with `jsdom` environment. Browser APIs (`browser.storage`, `browser.tabs`, `browser.runtime`) are mocked in `tests/setup.ts` using in-memory stores.
- Tests mirror source: one test file per background module (`apiBridge.test.ts`, `background.test.ts`, `conversationStore.test.ts`, `fetcher.test.ts`, `promptBuilder.test.ts`).
- `globalThis.browser` is set globally by setup — test files should not re-create it.

## Key Constraints

- `IMPLEMENTATION_PLAN.md` references `npm` commands — the repo actually uses **Bun** (`bun.lock` present, no `package-lock.json`). Prefer `bun` for all commands.
- Sessions use `browser.storage.session` (in-memory, cleared on browser close). Settings use `browser.storage.local` (persisted).
- The API key is only ever read in `src/background/apiBridge.ts`. The popup never accesses it directly.
