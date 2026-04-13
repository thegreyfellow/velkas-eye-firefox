# Velkas Eye

AI-powered Firefox extension that summarizes web pages and lets you chat about their content. Zero runtime dependencies.

## What it does

- Click the extension icon on any page — it fetches the content, sends it to an AI model, and returns a concise summary
- Continue chatting to ask follow-up questions about the page
- Supports YouTube video transcripts (via Innertube API) and generic web pages
- Sessions are tab-scoped and persist until the tab navigates or the browser closes
- API key, base URL, and model are configurable in the settings panel

## Requirements

- Firefox 142+ (Manifest V3)
- An OpenAI-compatible API endpoint

## Setup

```bash
bun install
bun run dist
```

Load in Firefox:

1. Open `about:debugging`
2. Click "This Firefox" → "Load Temporary Add-on"
3. Select `dist/manifest.json`
4. Click the extension icon, open Settings (gear icon), and enter your API key

## Configuration

| Setting  | Default | Description |
|----------|---------|-------------|
| API Key  | *(empty)* | Your API key. Required. |
| Base URL | *(empty)* | OpenAI-compatible API base URL (e.g. `https://api.example.com/v1`). Required. |
| Model    | *(empty)* | Model name passed in requests. Required. |

All settings are stored in `browser.storage.local` and persist across sessions.

## Architecture

```
src/
├── background/
│   ├── background.ts          message router & orchestrator
│   ├── fetcher.ts             YouTube transcript + generic web fetch
│   ├── promptBuilder.ts       system prompt construction
│   ├── conversationStore.ts   tab-scoped session memory
│   └── apiBridge.ts           AI API proxy (sole holder of API key)
├── popup/
│   ├── popup.html             chat UI
│   ├── popup.ts               chat logic
│   └── popup.css              dark theme styles
└── types/
    ├── messages.ts            shared TypeScript interfaces
    └── browser.d.ts           minimal browser API types
```

**No content scripts.** All fetching happens in the background script, which bypasses CORS for most public pages via `host_permissions`.

### Permissions

| Permission | Why |
|------------|-----|
| `activeTab` | Read the current tab URL on icon click |
| `storage` | Persist API key and session data |
| `host_permissions: *://*/*` | Allow background script to fetch arbitrary URLs |

## Data Flow

1. User clicks icon → popup reads `tab.url` + `tab.id`
2. Popup sends `INIT_TAB` to background
3. Background checks for existing session (restores if URL matches)
4. If new: `fetcher` extracts page content → `promptBuilder` builds system prompt → session created → AI generates summary
5. User sends messages → appended to session → AI responds with full context

Sessions live in `browser.storage.session` (in-memory, cleared on browser close). Navigating within a tab resets the session.

## Testing

```bash
bun run test            # run all tests
bun run test:watch      # watch mode
bun run test:coverage   # coverage report
```

83 tests covering all background modules with mocked API calls and browser APIs.

## Scripts

| Command | Description |
|---------|-------------|
| `bun run build` | Compile TypeScript to `dist/` |
| `bun run copy` | Sync version from `package.json` to `manifest.json`, copy manifest, HTML, CSS, and vendor libs to `dist/` |
| `bun run dist` | Build + copy (full distribution) |
| `bun run watch` | Watch TypeScript changes |
| `bun run package` | Build, copy, and zip `dist/` into `velkas-eye.zip` |
| `bun run release <--patch\|--minor\|--major>` | Bump version, build, package, commit, and tag |
| `bun run sync-version` | Sync `package.json` version into `manifest.json` |

## Contributing

### Versioning

`package.json` is the single source of truth for the extension version. The `manifest.json` version is synced automatically — never edit it manually.

- `bun run dist` runs `sync-version` before copying, so the manifest always matches the package version
- `bun run release <--patch|--minor|--major>` handles the full release flow in one command

### Releasing

```bash
bun run release --patch   # 1.0.1 → 1.0.2
bun run release --minor   # 1.0.1 → 1.1.0
bun run release --major   # 1.0.1 → 2.0.0
```

This single command:

1. Reads current version from `package.json` and increments accordingly
2. Updates the version in both `package.json` and `manifest.json`
3. Builds and packages the extension into `velkas-eye.zip`
4. Commits with message `Release v<version>`
5. Creates an annotated git tag `v<version>`

To push the release after reviewing:

```bash
git push --follow-tags
```

## Tech Stack

- Vanilla TypeScript — zero runtime dependencies
- `tsc` only build (ES modules, no bundler)
- Vitest for testing
- Bun for package management
- Firefox MV3 with `"type": "module"` background scripts

## License

GPLv3
