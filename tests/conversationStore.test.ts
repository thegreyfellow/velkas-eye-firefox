import { describe, it, expect, beforeEach } from 'vitest';
import {
  getSession,
  getSessionForUrl,
  createSession,
  appendMessage,
  getMessages,
  clearSession,
} from '../src/background/conversationStore.js';
import type { ChatMessage } from '../src/types/messages.js';

const storage = () => (globalThis as any).browser.storage.session;

describe('conversationStore', () => {
  const tabId = 42;
  const url = 'https://example.com/article';

  beforeEach(() => {
    storage().clear();
  });

  describe('createSession', () => {
    it('creates a new session with system prompt as first message', async () => {
      const session = await createSession(tabId, url, 'You are helpful.');
      expect(session.tabId).toBe(tabId);
      expect(session.url).toBe(url);
      expect(session.messages).toHaveLength(1);
      expect(session.messages[0]).toEqual({ role: 'system', content: 'You are helpful.' });
    });

    it('persists the session to browser.storage.session', async () => {
      await createSession(tabId, url, 'System prompt');
      const raw = storage().store[`session_${tabId}`];
      expect(raw).toBeDefined();
      expect(raw.url).toBe(url);
      expect(raw.messages[0].role).toBe('system');
    });
  });

  describe('getSession', () => {
    it('returns null when no session exists', async () => {
      const session = await getSession(tabId);
      expect(session).toBeNull();
    });

    it('returns the session when it exists', async () => {
      await createSession(tabId, url, 'Prompt');
      const session = await getSession(tabId);
      expect(session).not.toBeNull();
      expect(session!.url).toBe(url);
    });
  });

  describe('getSessionForUrl', () => {
    it('returns null when no session exists', async () => {
      const session = await getSessionForUrl(tabId, url);
      expect(session).toBeNull();
    });

    it('returns session when URL matches', async () => {
      await createSession(tabId, url, 'Prompt');
      const session = await getSessionForUrl(tabId, url);
      expect(session).not.toBeNull();
      expect(session!.url).toBe(url);
    });

    it('returns null and clears session when URL changes', async () => {
      await createSession(tabId, url, 'Prompt');
      const session = await getSessionForUrl(tabId, 'https://example.com/different');
      expect(session).toBeNull();

      const raw = storage().store[`session_${tabId}`];
      expect(raw).toBeUndefined();
    });

    it('does not clear session when URL matches exactly', async () => {
      await createSession(tabId, url, 'Prompt');
      await getSessionForUrl(tabId, url);
      const raw = storage().store[`session_${tabId}`];
      expect(raw).toBeDefined();
    });
  });

  describe('appendMessage', () => {
    it('appends a user message to the session', async () => {
      await createSession(tabId, url, 'Prompt');
      const msg: ChatMessage = { role: 'user', content: 'Hello' };
      await appendMessage(tabId, msg);

      const messages = await getMessages(tabId);
      expect(messages).toHaveLength(2);
      expect(messages[1]).toEqual(msg);
    });

    it('appends an assistant message after a user message', async () => {
      await createSession(tabId, url, 'Prompt');
      await appendMessage(tabId, { role: 'user', content: 'Hi' });
      await appendMessage(tabId, { role: 'assistant', content: 'Hello!' });

      const messages = await getMessages(tabId);
      expect(messages).toHaveLength(3);
      expect(messages[2]).toEqual({ role: 'assistant', content: 'Hello!' });
    });

    it('throws when no session exists for the tab', async () => {
      await expect(
        appendMessage(999, { role: 'user', content: 'Hi' }),
      ).rejects.toThrow('No session for tab 999');
    });

    it('persists appended messages to storage', async () => {
      await createSession(tabId, url, 'Prompt');
      await appendMessage(tabId, { role: 'user', content: 'Question' });

      const raw = storage().store[`session_${tabId}`];
      expect(raw.messages).toHaveLength(2);
      expect(raw.messages[1].content).toBe('Question');
    });
  });

  describe('getMessages', () => {
    it('returns empty array when no session exists', async () => {
      const messages = await getMessages(tabId);
      expect(messages).toEqual([]);
    });

    it('returns all messages in the session', async () => {
      await createSession(tabId, url, 'System');
      await appendMessage(tabId, { role: 'user', content: 'Q1' });
      await appendMessage(tabId, { role: 'assistant', content: 'A1' });

      const messages = await getMessages(tabId);
      expect(messages).toHaveLength(3);
      expect(messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant']);
    });
  });

  describe('clearSession', () => {
    it('removes the session from storage', async () => {
      await createSession(tabId, url, 'Prompt');
      expect(storage().store[`session_${tabId}`]).toBeDefined();

      await clearSession(tabId);
      expect(storage().store[`session_${tabId}`]).toBeUndefined();
    });

    it('does not throw when clearing a non-existent session', async () => {
      await expect(clearSession(999)).resolves.toBeUndefined();
    });

    it('does not affect other tab sessions', async () => {
      await createSession(1, 'https://a.com', 'Prompt A');
      await createSession(2, 'https://b.com', 'Prompt B');

      await clearSession(1);

      expect(storage().store['session_1']).toBeUndefined();
      expect(storage().store['session_2']).toBeDefined();
    });
  });

  describe('session isolation', () => {
    it('maintains separate sessions for different tabs', async () => {
      await createSession(1, 'https://a.com', 'Prompt A');
      await createSession(2, 'https://b.com', 'Prompt B');

      await appendMessage(1, { role: 'user', content: 'Tab 1 question' });
      await appendMessage(2, { role: 'user', content: 'Tab 2 question' });

      const msgs1 = await getMessages(1);
      const msgs2 = await getMessages(2);

      expect(msgs1).toHaveLength(2);
      expect(msgs2).toHaveLength(2);
      expect(msgs1[1].content).toBe('Tab 1 question');
      expect(msgs2[1].content).toBe('Tab 2 question');
    });

    it('clearing one session does not affect another', async () => {
      await createSession(10, 'https://a.com', 'A');
      await createSession(20, 'https://b.com', 'B');

      await clearSession(10);

      expect(await getSession(10)).toBeNull();
      expect(await getSession(20)).not.toBeNull();
    });
  });
});
