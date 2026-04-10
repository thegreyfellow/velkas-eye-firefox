import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import type { RequestMessage } from '../src/types/messages.js';

const fetchContentMock = vi.fn();
const buildSystemPromptMock = vi.fn();
const callAIMock = vi.fn();
const getSessionForUrlMock = vi.fn();
const createSessionMock = vi.fn();
const appendMessageMock = vi.fn();
const getMessagesMock = vi.fn();
const clearSessionMock = vi.fn();

vi.mock('../src/background/fetcher.js', () => ({
  fetchContent: fetchContentMock,
}));

vi.mock('../src/background/promptBuilder.js', () => ({
  buildSystemPrompt: buildSystemPromptMock,
}));

vi.mock('../src/background/apiBridge.js', () => ({
  callAI: callAIMock,
}));

vi.mock('../src/background/conversationStore.js', () => ({
  getSessionForUrl: getSessionForUrlMock,
  createSession: createSessionMock,
  appendMessage: appendMessageMock,
  getMessages: getMessagesMock,
  clearSession: clearSessionMock,
}));

let messageListener: (
  message: RequestMessage,
  sender: any,
  sendResponse: (response?: any) => void,
) => boolean;

beforeAll(async () => {
  const onMessageAddListener = (globalThis as any).browser.runtime.onMessage.addListener;
  onMessageAddListener.mockReset();
  await import('../src/background/background.js');
  messageListener = onMessageAddListener.mock.calls[0][0];
});

function sendMessage(msg: RequestMessage): Promise<any> {
  return new Promise((resolve) => {
    const result = messageListener(msg, {}, resolve);
    expect(result).toBe(true);
  });
}

function resetMocks() {
  fetchContentMock.mockReset();
  buildSystemPromptMock.mockReset();
  callAIMock.mockReset();
  getSessionForUrlMock.mockReset();
  createSessionMock.mockReset();
  appendMessageMock.mockReset();
  getMessagesMock.mockReset();
  clearSessionMock.mockReset();

  fetchContentMock.mockResolvedValue({
    contentType: 'article',
    text: 'Page content here',
    url: 'https://example.com',
  });

  buildSystemPromptMock.mockReturnValue('System prompt for the page');

  callAIMock.mockResolvedValue('AI summary of the page');

  getSessionForUrlMock.mockResolvedValue(null);

  createSessionMock.mockImplementation(
    async (tabId: number, url: string, prompt: string) => ({
      tabId,
      url,
      messages: [{ role: 'system', content: prompt }],
    }),
  );

  appendMessageMock.mockResolvedValue(undefined);

  getMessagesMock.mockResolvedValue([
    { role: 'system', content: 'System prompt' },
    { role: 'user', content: 'Please summarize this page.' },
    { role: 'assistant', content: 'AI summary' },
  ]);

  clearSessionMock.mockResolvedValue(undefined);
}

describe('background (orchestrator)', () => {
  beforeEach(resetMocks);

  describe('INIT_TAB', () => {
    const tabId = 1;
    const url = 'https://example.com/article';

    it('restores existing session when URL matches', async () => {
      const existingMessages = [
        { role: 'system', content: 'Prompt' },
        { role: 'assistant', content: 'Previous summary' },
      ];
      getSessionForUrlMock.mockResolvedValue({
        tabId,
        url,
        messages: existingMessages,
      });

      const response = await sendMessage({ type: 'INIT_TAB', tabId, url });

      expect(response.status).toBe('restored');
      expect(response.history).toEqual(existingMessages);
      expect(fetchContentMock).not.toHaveBeenCalled();
      expect(callAIMock).not.toHaveBeenCalled();
    });

    it('fetches content and creates new session when no session exists', async () => {
      const response = await sendMessage({ type: 'INIT_TAB', tabId, url });

      expect(response.status).toBe('new');
      expect(fetchContentMock).toHaveBeenCalledWith(url);
      expect(buildSystemPromptMock).toHaveBeenCalledWith(
        expect.objectContaining({
          contentType: 'article',
          text: 'Page content here',
        }),
      );
      expect(createSessionMock).toHaveBeenCalledWith(
        tabId,
        url,
        'System prompt for the page',
      );
      expect(callAIMock).toHaveBeenCalled();
    });

    it('auto-sends a summary request as the first user message', async () => {
      await sendMessage({ type: 'INIT_TAB', tabId, url });

      const userAppend = appendMessageMock.mock.calls.find(
        (c: any) => c[1].role === 'user',
      );
      expect(userAppend).toBeDefined();
      expect(userAppend![1].content).toBe('Please summarize this page.');
    });

    it('stores the AI summary as an assistant message', async () => {
      await sendMessage({ type: 'INIT_TAB', tabId, url });

      const assistantAppend = appendMessageMock.mock.calls.find(
        (c: any) => c[1].role === 'assistant',
      );
      expect(assistantAppend).toBeDefined();
      expect(assistantAppend![1].content).toBe('AI summary of the page');
    });

    it('returns the summary in the response for new sessions', async () => {
      const response = await sendMessage({ type: 'INIT_TAB', tabId, url });
      expect(response.summary).toBe('AI summary of the page');
    });

    it('returns history from getMessages', async () => {
      const response = await sendMessage({ type: 'INIT_TAB', tabId, url });
      expect(response.history).toBeDefined();
      expect(Array.isArray(response.history)).toBe(true);
      expect(getMessagesMock).toHaveBeenCalledWith(tabId);
    });

    it('handles fetcher failure gracefully', async () => {
      fetchContentMock.mockResolvedValue({
        contentType: 'unknown',
        text: '[Content could not be loaded for this page]',
        url,
      });

      const response = await sendMessage({ type: 'INIT_TAB', tabId, url });
      expect(response.status).toBe('new');
      expect(buildSystemPromptMock).toHaveBeenCalledWith(
        expect.objectContaining({ contentType: 'unknown' }),
      );
    });

    it('handles API failure gracefully', async () => {
      callAIMock.mockRejectedValue(new Error('API key not configured'));

      const response = await sendMessage({ type: 'INIT_TAB', tabId, url });
      expect(response.error).toBe('API key not configured');
    });

    it('calls fetchContent before buildSystemPrompt', async () => {
      const order: string[] = [];
      fetchContentMock.mockImplementation(async () => {
        order.push('fetch');
        return { contentType: 'article', text: 'text', url };
      });
      buildSystemPromptMock.mockImplementation(() => {
        order.push('buildPrompt');
        return 'prompt';
      });

      await sendMessage({ type: 'INIT_TAB', tabId, url });
      expect(order).toEqual(['fetch', 'buildPrompt']);
    });
  });

  describe('SEND_MESSAGE', () => {
    const tabId = 5;

    it('appends user message and calls AI', async () => {
      getMessagesMock.mockResolvedValue([
        { role: 'system', content: 'Prompt' },
        { role: 'user', content: 'Hello' },
      ]);
      callAIMock.mockResolvedValue('Response text');

      const response = await sendMessage({
        type: 'SEND_MESSAGE',
        tabId,
        text: 'Hello',
      });

      expect(appendMessageMock).toHaveBeenCalledWith(tabId, {
        role: 'user',
        content: 'Hello',
      });
      expect(callAIMock).toHaveBeenCalled();
      expect(response.reply).toBe('Response text');
    });

    it('appends the AI reply to the session', async () => {
      callAIMock.mockResolvedValue('AI reply');

      await sendMessage({ type: 'SEND_MESSAGE', tabId, text: 'Question' });

      const assistantAppend = appendMessageMock.mock.calls.find(
        (c: any) => c[1].role === 'assistant',
      );
      expect(assistantAppend).toBeDefined();
      expect(assistantAppend![1].content).toBe('AI reply');
    });

    it('sends full message history to the API', async () => {
      const fullHistory = [
        { role: 'system', content: 'Prompt' },
        { role: 'user', content: 'Summarize' },
        { role: 'assistant', content: 'Summary' },
        { role: 'user', content: 'Follow up' },
      ];
      getMessagesMock.mockResolvedValue(fullHistory);

      await sendMessage({ type: 'SEND_MESSAGE', tabId, text: 'Follow up' });

      expect(callAIMock).toHaveBeenCalledWith(fullHistory);
    });

    it('handles API error gracefully', async () => {
      callAIMock.mockRejectedValue(new Error('Rate limited'));

      const response = await sendMessage({
        type: 'SEND_MESSAGE',
        tabId,
        text: 'Hi',
      });

      expect(response.error).toBe('Rate limited');
    });
  });

  describe('CLEAR_SESSION', () => {
    it('clears the session for the given tab', async () => {
      const response = await sendMessage({
        type: 'CLEAR_SESSION',
        tabId: 99,
      });

      expect(clearSessionMock).toHaveBeenCalledWith(99);
      expect(response.status).toBe('cleared');
    });

    it('passes the correct tabId', async () => {
      await sendMessage({ type: 'CLEAR_SESSION', tabId: 42 });
      expect(clearSessionMock).toHaveBeenCalledWith(42);
    });
  });

  describe('unknown message type', () => {
    it('returns an error for unrecognized message types', () => {
      const result = messageListener(
        { type: 'UNKNOWN_TYPE' } as any,
        {},
        () => {},
      );
      expect(result).toBe(false);
    });
  });

  describe('sendResponse contract', () => {
    it('returns true from listener to keep channel open for async', () => {
      const sendResponse = vi.fn();
      const result = messageListener(
        { type: 'INIT_TAB', tabId: 1, url: 'https://example.com' },
        {},
        sendResponse,
      );
      expect(result).toBe(true);
    });

    it('calls sendResponse with result on success', async () => {
      const sendResponse = vi.fn();

      messageListener(
        { type: 'INIT_TAB', tabId: 1, url: 'https://example.com' },
        {},
        sendResponse,
      );

      await vi.waitFor(() => expect(sendResponse).toHaveBeenCalled());
      expect(sendResponse.mock.calls[0][0]).not.toHaveProperty('error');
    });

    it('calls sendResponse with error on failure', async () => {
      callAIMock.mockRejectedValue(new Error('Something broke'));
      const sendResponse = vi.fn();

      messageListener(
        { type: 'INIT_TAB', tabId: 1, url: 'https://example.com' },
        {},
        sendResponse,
      );

      await vi.waitFor(() => expect(sendResponse).toHaveBeenCalled());
      expect(sendResponse.mock.calls[0][0].error).toBe('Something broke');
    });
  });
});
