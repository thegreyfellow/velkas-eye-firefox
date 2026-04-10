# Velkas-Eye — Implementation Plan

Firefox MV3 extension. AI-powered page summarizer and chat assistant.
Zero runtime dependencies. Vanilla TypeScript. `tsc` only build.

## Project Scaffolding

### `package.json`

```json
{
  "name": "velkas-eye",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "tsc",
    "watch": "tsc --watch",
    "copy": "cp manifest.json dist/ && cp -r src/popup/popup.html src/popup/popup.css dist/popup/",
    "dist": "npm run build && npm run copy"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "@types/webextension": "^0.0.200"
  }
}
```

### `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": false,
    "sourceMap": false
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules"]
}
```

### `manifest.json`

```json
{
  "manifest_version": 3,
  "name": "Velkas Eye",
  "version": "1.0",
  "description": "AI-powered page summarizer and chat assistant",
  "permissions": ["activeTab", "storage"],
  "host_permissions": ["*://*/*"],
  "background": {
    "scripts": ["background/background.js"],
    "type": "module"
  },
  "action": {
    "default_popup": "popup/popup.html",
    "default_title": "Velkas Eye"
  }
}
```

## File Structure

```
velkas-eye/
├── manifest.json
├── tsconfig.json
├── package.json
├── .gitignore
│
├── src/
│   ├── background/
│   │   ├── background.ts
│   │   ├── fetcher.ts
│   │   ├── promptBuilder.ts
│   │   ├── conversationStore.ts
│   │   └── apiBridge.ts
│   │
│   ├── popup/
│   │   ├── popup.html
│   │   ├── popup.ts
│   │   └── popup.css
│   │
│   └── types/
│       └── messages.ts
│
└── dist/                     ← gitignored, compiled output
    ├── manifest.json
    ├── background/
    │   ├── background.js
    │   ├── fetcher.js
    │   ├── promptBuilder.js
    │   ├── conversationStore.js
    │   └── apiBridge.js
    ├── popup/
    │   ├── popup.html
    │   ├── popup.js
    │   └── popup.css
    └── types/
        └── messages.js
```

## `src/types/messages.ts` — Shared Message Types

```ts
export interface InitTabMessage {
  type: 'INIT_TAB';
  tabId: number;
  url: string;
}

export interface SendMessageMessage {
  type: 'SEND_MESSAGE';
  tabId: number;
  text: string;
}

export interface ClearSessionMessage {
  type: 'CLEAR_SESSION';
  tabId: number;
}

export type RequestMessage =
  | InitTabMessage
  | SendMessageMessage
  | ClearSessionMessage;

export interface InitTabResponse {
  status: 'new' | 'restored';
  summary?: string;
  history: ChatMessage[];
}

export interface SendMessageResponse {
  reply: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface FetchedContent {
  contentType: 'youtube' | 'article' | 'documentation' | 'unknown';
  text: string;
  url: string;
}

export interface Settings {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  baseUrl: 'https://api.z.ai/api/coding/paas/v4',
  model: 'glm-4.7',
};
```

## `src/background/fetcher.ts` — Dual-Path Content Loader

**Exported function:**

```ts
export async function fetchContent(url: string): Promise<FetchedContent>
```

### YouTube path

Triggered when URL matches `/youtube\.com\/watch\?v=/`:

1. Extract `videoId` via regex: `/watch\?v=([a-zA-Z0-9_-]{11})/`
2. POST to `https://www.youtube.com/youtubei/v1/player`:
   ```json
   {
     "videoId": "<id>",
     "context": {
       "client": {
         "clientName": "WEB",
         "clientVersion": "2.20231219.04.00",
         "hl": "en"
       }
     }
   }
   ```
3. Parse response → `captions.playerCaptionsTracklistRenderer.captionTracks[0].baseUrl`
4. Fetch caption URL with `&fmt=json3`
5. Parse JSON3 → flatten `events[].segs[].utf8` into plain text
6. Return `{ contentType: 'youtube', text, url }`

### Generic web path

Fallback for all other URLs:

1. `fetch(url)` from background
2. `new DOMParser().parseFromString(html, 'text/html')`
3. Remove boilerplate: `nav`, `footer`, `header`, `script`, `style`, `noscript`, `svg` elements
4. Extract `document.body.innerText`
5. Truncate to 30,000 chars
6. Content type heuristic:
   - URL contains `docs.`, `developer.`, `/docs/`, `/api/` → `'documentation'`
   - Otherwise → `'article'`
7. Return `{ contentType, text, url }`

### Error handling

- Any failure (CORS, 403, timeout, no captions) → return `{ contentType: 'unknown', text: '[Content could not be loaded for this page]', url }`
- Never crashes. Always returns a valid `FetchedContent`.

## `src/background/promptBuilder.ts` — System Prompt Construction

**Exported function:**

```ts
export function buildSystemPrompt(content: FetchedContent): string
```

**Output:**

```
You are a helpful assistant analyzing web content.
The current page is: <url>
Content type: <contentType>

<text>

Your first response must be a concise summary of the content above.
After summarizing, answer any user questions about the content.
```

## `src/background/conversationStore.ts` — Tab-Scoped Memory

**Internal structure:**

```ts
interface Session {
  tabId: number;
  url: string;
  messages: ChatMessage[];
}
```

**Exported functions:**

```ts
export async function getSession(tabId: number): Promise<Session | null>
export async function createSession(tabId: number, url: string, systemPrompt: string): Promise<Session>
export async function appendMessage(tabId: number, message: ChatMessage): Promise<void>
export async function clearSession(tabId: number): Promise<void>
```

**Implementation:**

- Backed by `browser.storage.session` — in-memory, cleared on browser close
- Key pattern: `session_${tabId}`
- `getSession` checks stored `url` against current URL. If URL changed → auto-clear, return `null` (triggers re-fetch by orchestrator)

## `src/background/apiBridge.ts` — Secure API Proxy

**Exported function:**

```ts
export async function callAI(messages: ChatMessage[]): Promise<string>
```

**Implementation:**

1. `browser.storage.local.get(['apiKey', 'baseUrl', 'model'])` — merge with `DEFAULT_SETTINGS`
2. If `apiKey` is empty → throw `"API key not configured. Open settings to set it."`
3. Build endpoint: `${baseUrl}/chat/completions`
4. `fetch(endpoint, { method: 'POST', headers: { 'Authorization': 'Bearer <apiKey>', 'Content-Type': 'application/json' }, body: JSON.stringify({ model, messages }) })`
5. Parse response → `choices[0].message.content`
6. Return the text

This is the only file that reads the API key. The popup never sees it.

## `src/background/background.ts` — Orchestrator

**Message listener:**

```ts
browser.runtime.onMessage.addListener(
  (message: RequestMessage, _sender, sendResponse) => {
    handleMessage(message).then(sendResponse).catch(err => {
      sendResponse({ error: err.message });
    });
    return true; // keep channel open for async
  }
);
```

### INIT_TAB handler

1. `getSession(tabId)` → if session exists and URL matches → return `{ status: 'restored', history: session.messages }`
2. No session / URL changed:
   - `fetchContent(url)`
   - `buildSystemPrompt(content)`
   - `createSession(tabId, url, systemPrompt)`
   - Synthetic user message: `{ role: 'user', content: 'Please summarize this page.' }`
   - `callAI(messages)` → get summary
   - `appendMessage(tabId, { role: 'assistant', content: summary })`
   - Return `{ status: 'new', summary, history: session.messages }`

### SEND_MESSAGE handler

1. `appendMessage(tabId, { role: 'user', content: text })`
2. Get session → `callAI(session.messages)`
3. `appendMessage(tabId, { role: 'assistant', content: reply })`
4. Return `{ reply }`

### CLEAR_SESSION handler

1. `clearSession(tabId)`
2. Return `{ status: 'cleared' }`

### Import paths

Must use `.js` extensions for native ES modules:

```ts
import { fetchContent } from './fetcher.js';
import { buildSystemPrompt } from './promptBuilder.js';
import { getSession, createSession, appendMessage, clearSession } from './conversationStore.js';
import { callAI } from './apiBridge.js';
import type { RequestMessage } from '../types/messages.js';
```

## `src/popup/popup.html` — Chat UI Shell

```
┌─────────────────────────────────────┐
│  Velkas Eye              [⚙ Settings]│
├─────────────────────────────────────┤
│                                     │
│  [Chat messages area — scrollable]  │
│                                     │
│  🤖 Summary of the page...          │
│                                     │
│  👤 How does X work?                │
│                                     │
│  🤖 Based on the content, X is...   │
│                                     │
├─────────────────────────────────────┤
│  [Type a message...]      [Send]    │
└─────────────────────────────────────┘
```

Settings panel (toggleable overlay):

```
┌─────────────────────────────────────┐
│  Settings                          │
│                                     │
│  API Key                            │
│  [••••••••••••••••••]               │
│                                     │
│  Base URL                           │
│  [https://api.z.ai/api/...]         │
│                                     │
│  Model                              │
│  [glm-4.7]                           │
│                                     │
│  [Save]            [Close]          │
└─────────────────────────────────────┘
```

No frameworks. Vanilla HTML. `popup.ts` does all DOM manipulation.

## `src/popup/popup.css` — Styles

- Dark theme by default
- Chat bubbles: assistant left-aligned, user right-aligned
- Settings panel as overlay/modal
- Scrollable chat area, fixed input bar at bottom
- No CSS framework. No external fonts. Pure CSS.

## `src/popup/popup.ts` — Chat Logic

### On popup open

1. `browser.tabs.query({ active: true, currentWindow: true })` → get `tab.id`, `tab.url`
2. Send `INIT_TAB` to background: `browser.runtime.sendMessage({ type: 'INIT_TAB', tabId: tab.id, url: tab.url })`
3. If `status === 'restored'` → render `history` array as chat messages
4. If `status === 'new'` → render `summary` as first assistant message
5. Show loading state while waiting

### On user sends message

1. Render user message in chat immediately
2. Send `SEND_MESSAGE`: `browser.runtime.sendMessage({ type: 'SEND_MESSAGE', tabId, text })`
3. Render `reply` as assistant message
4. Show loading state while waiting

### Settings panel

1. On settings icon click → toggle settings overlay
2. Load current settings: `browser.storage.local.get(['apiKey', 'baseUrl', 'model'])` → fill inputs, falling back to `DEFAULT_SETTINGS`
3. On save: `browser.storage.local.set({ apiKey, baseUrl, model })` → close overlay
4. All three fields: API key (password input), base URL (text input), model (text input)

### Clear button

1. Send `CLEAR_SESSION`: `browser.runtime.sendMessage({ type: 'CLEAR_SESSION', tabId })`
2. Clear chat DOM

## Settings Storage

| Field    | Storage key | Default                                       |
|----------|-------------|-----------------------------------------------|
| API Key  | `apiKey`    | `''` (empty — user must set)                  |
| Base URL | `baseUrl`   | `https://api.z.ai/api/coding/paas/v4`         |
| Model    | `model`     | `glm-4.7`                                      |

Stored in `browser.storage.local` — persists across sessions.

## Build & Run

```bash
npm install                    # installs typescript only
npm run dist                   # compile + copy static files
```

Load in Firefox: `about:debugging` → "This Firefox" → "Load Temporary Add-on" → select `dist/manifest.json`.

## Data Flow

```
[User clicks extension icon]
         │
         ▼ (activeTab grants temporary URL access)
    popup.ts
    reads tab.url + tab.id
         │
         ▼ browser.runtime.sendMessage({ type: 'INIT_TAB', tabId, url })
    background.ts
         │
         ├─► getSession(tabId) → exists + URL matches?
         │       └─► Yes → return { status: 'restored', history }
         │       └─► No ↓
         │
         ├─► fetcher.ts
         │       ├─ YouTube URL → Innertube API → transcript
         │       └─ Other URL → fetch → DOMParser → body text
         │       returns { contentType, text, url }
         │
         ├─► promptBuilder.ts → system prompt string
         │
         ├─► conversationStore.ts → createSession()
         │
         ├─► apiBridge.ts → callAI(messages)
         │       reads apiKey + baseUrl + model from storage.local
         │       POST ${baseUrl}/chat/completions
         │       returns assistant reply
         │
         ├─► conversationStore.ts → appendMessage(assistant reply)
         │
         └─► return { status: 'new', summary, history }
         │
         ▼
    popup.ts renders chat messages
         │
         ▼ [User types question]
    popup.ts → SEND_MESSAGE → background.ts
         → appendMessage(user) → callAI() → appendMessage(assistant) → return reply
         → popup.ts renders reply
```

## Build Order

| #  | File                                        | Depends On   |
|----|---------------------------------------------|--------------|
| 1  | `package.json`, `tsconfig.json`, `.gitignore` | Nothing      |
| 2  | `manifest.json`                             | Nothing      |
| 3  | `src/types/messages.ts`                     | Nothing      |
| 4  | `src/background/fetcher.ts`                 | messages.ts  |
| 5  | `src/background/promptBuilder.ts`           | messages.ts  |
| 6  | `src/background/conversationStore.ts`       | messages.ts  |
| 7  | `src/background/apiBridge.ts`               | messages.ts  |
| 8  | `src/background/background.ts`              | All above    |
| 9  | `src/popup/popup.html`                      | Nothing      |
| 10 | `src/popup/popup.css`                       | Nothing      |
| 11 | `src/popup/popup.ts`                        | messages.ts  |
