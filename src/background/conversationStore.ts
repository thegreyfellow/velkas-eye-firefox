import type { ChatMessage } from '../types/messages.js';

interface Session {
  tabId: number;
  url: string;
  messages: ChatMessage[];
}

function storageKey(tabId: number): string {
  return `session_${tabId}`;
}

export async function getSession(tabId: number): Promise<Session | null> {
  const result = await browser.storage.session.get(storageKey(tabId));
  const session = result[storageKey(tabId)] as Session | undefined;
  return session ?? null;
}

export async function getSessionForUrl(tabId: number, url: string): Promise<Session | null> {
  const session = await getSession(tabId);
  if (!session) return null;
  if (session.url !== url) {
    await clearSession(tabId);
    return null;
  }
  return session;
}

export async function createSession(
  tabId: number,
  url: string,
  systemPrompt: string,
): Promise<Session> {
  const session: Session = {
    tabId,
    url,
    messages: [{ role: 'system', content: systemPrompt }],
  };
  await browser.storage.session.set({ [storageKey(tabId)]: session });
  return session;
}

export async function appendMessage(
  tabId: number,
  message: ChatMessage,
): Promise<void> {
  const session = await getSession(tabId);
  if (!session) throw new Error(`No session for tab ${tabId}`);
  session.messages.push(message);
  await browser.storage.session.set({ [storageKey(tabId)]: session });
}

export async function getMessages(tabId: number): Promise<ChatMessage[]> {
  const session = await getSession(tabId);
  return session?.messages ?? [];
}

export async function clearSession(tabId: number): Promise<void> {
  await browser.storage.session.remove(storageKey(tabId));
}
