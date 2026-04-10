import type { RequestMessage } from '../types/messages.js';
import { fetchContent } from './fetcher.js';
import { buildSystemPrompt } from './promptBuilder.js';
import {
  getSessionForUrl,
  createSession,
  appendMessage,
  getMessages,
  clearSession,
} from './conversationStore.js';
import { callAI } from './apiBridge.js';

async function handleInitTab(tabId: number, url: string) {
  const existing = await getSessionForUrl(tabId, url);
  if (existing) {
    return { status: 'restored' as const, history: existing.messages };
  }

  const content = await fetchContent(url);
  const systemPrompt = buildSystemPrompt(content);
  const session = await createSession(tabId, url, systemPrompt);

  await appendMessage(tabId, {
    role: 'user',
    content: 'Please summarize this page.',
  });

  const messages = await getMessages(tabId);
  const summary = await callAI(messages);

  await appendMessage(tabId, { role: 'assistant', content: summary });

  const history = await getMessages(tabId);
  return { status: 'new' as const, summary, history };
}

async function handleSendMessage(tabId: number, text: string) {
  await appendMessage(tabId, { role: 'user', content: text });
  const messages = await getMessages(tabId);
  const reply = await callAI(messages);
  await appendMessage(tabId, { role: 'assistant', content: reply });
  return { reply };
}

async function handleClearSession(tabId: number) {
  await clearSession(tabId);
  return { status: 'cleared' as const };
}

browser.runtime.onMessage.addListener(
  (message: RequestMessage, _sender, sendResponse) => {
    let promise: Promise<any>;

    switch (message.type) {
      case 'INIT_TAB':
        promise = handleInitTab(message.tabId, message.url);
        break;
      case 'SEND_MESSAGE':
        promise = handleSendMessage(message.tabId, message.text);
        break;
      case 'CLEAR_SESSION':
        promise = handleClearSession(message.tabId);
        break;
      default:
        sendResponse({ error: 'Unknown message type' });
        return false;
    }

    promise
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ error: err.message }));

    return true;
  },
);
