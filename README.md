# Velkas Eye

AI-powered Firefox extension that summarizes web pages and lets you chat about their content. Zero runtime dependencies.

## What it does

- Click the extension icon on any page — it fetches the content, sends it to an AI model, and returns a concise summary
- Continue chatting to ask follow-up questions about the page
- Supports YouTube video transcripts (via Innertube API) and generic web pages
- Sessions are tab-scoped and persist until the tab navigates or the browser closes
- API key, base URL, and model are configurable in the settings panel

## Requirements

- Firefox 109+ (Manifest V3)
- An OpenAI-compatible API endpoint (e.g. [z.ai](https://z.ai), OpenRouter, Together, local Ollama)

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
| Base URL | `https://api.z.ai/api/coding/paas/v4` | OpenAI-compatible API base URL |
| Model    | `glm-4.7` | Model name passed in requests |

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
bun test              # run all tests
bun run test:watch    # watch mode
bun run test:coverage # coverage report
```

83 tests covering all background modules with mocked API calls and browser APIs.

## Scripts

| Command | Description |
|---------|-------------|
| `bun run build` | Compile TypeScript to `dist/` |
| `bun run copy` | Copy manifest, HTML, and CSS to `dist/` |
| `bun run dist` | Build + copy (full distribution) |
| `bun run watch` | Watch TypeScript changes |

## Tech Stack

- Vanilla TypeScript — zero runtime dependencies
- `tsc` only build (ES modules, no bundler)
- Vitest for testing
- Bun for package management
- Firefox MV3 with `"type": "module"` background scripts

## License

MIT
