import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('apiBridge', () => {
  let callAI: typeof import('../src/background/apiBridge.js').callAI;

  const localStorage = () => (globalThis as any).browser.storage.local;

  beforeEach(async () => {
    vi.restoreAllMocks();
    localStorage().clear();
    callAI = (await import('../src/background/apiBridge.js')).callAI;
  });

  const mockApiSuccess = (content: string) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content } }],
        }),
        { status: 200 },
      ),
    );
  };

  it('throws when API key is not configured', async () => {
    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow(
      'API key not configured',
    );
  });

  it('sends request to the correct endpoint with auth header', async () => {
    localStorage().store.apiKey = 'sk-test-key';
    localStorage().store.baseUrl = 'https://api.example.com/v1';
    localStorage().store.model = 'glm-4.7';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Hello!' } }] }),
        { status: 200 },
      ),
    );

    await callAI([{ role: 'user', content: 'Hi' }]);

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.example.com/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Authorization': 'Bearer sk-test-key',
          'Content-Type': 'application/json',
        }),
      }),
    );
  });

  it('sends the correct model and messages in the request body', async () => {
    localStorage().store.apiKey = 'sk-test';
    localStorage().store.baseUrl = 'https://api.z.ai/api/coding/paas/v4';
    localStorage().store.model = 'glm-4.5-air';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Reply' } }] }),
        { status: 200 },
      ),
    );

    const messages = [
      { role: 'system', content: 'You are helpful' },
      { role: 'user', content: 'What is 2+2?' },
    ];
    await callAI(messages);

    const body = JSON.parse((fetchSpy.mock.calls[0] as any)[1].body);
    expect(body.model).toBe('glm-4.5-air');
    expect(body.messages).toEqual(messages);
  });

  it('returns the assistant reply content', async () => {
    localStorage().store.apiKey = 'sk-test';
    mockApiSuccess('The answer is 4.');

    const result = await callAI([{ role: 'user', content: '2+2?' }]);
    expect(result).toBe('The answer is 4.');
  });

  it('uses default baseUrl when not configured', async () => {
    localStorage().store.apiKey = 'sk-test';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'OK' } }] }),
        { status: 200 },
      ),
    );

    await callAI([{ role: 'user', content: 'Hi' }]);

    const calledUrl = (fetchSpy.mock.calls[0] as any)[0] as string;
    expect(calledUrl).toBe('https://api.z.ai/api/coding/paas/v4/chat/completions');
  });

  it('uses default model when not configured', async () => {
    localStorage().store.apiKey = 'sk-test';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'OK' } }] }),
        { status: 200 },
      ),
    );

    await callAI([{ role: 'user', content: 'Hi' }]);

    const body = JSON.parse((fetchSpy.mock.calls[0] as any)[1].body);
    expect(body.model).toBe('glm-4.7');
  });

  it('throws on non-200 API response', async () => {
    localStorage().store.apiKey = 'sk-test';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Rate limited', { status: 429 }),
    );

    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow('429');
  });

  it('includes error body in the thrown message', async () => {
    localStorage().store.apiKey = 'sk-test';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Invalid API key', { status: 401 }),
    );

    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow(
      'Invalid API key',
    );
  });

  it('throws when response has no choices', async () => {
    localStorage().store.apiKey = 'sk-test';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ choices: [] }), { status: 200 }),
    );

    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow(
      'No response content from API',
    );
  });

  it('throws when response has empty content', async () => {
    localStorage().store.apiKey = 'sk-test';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }), { status: 200 }),
    );

    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow(
      'No response content from API',
    );
  });

  it('throws when response has null content', async () => {
    localStorage().store.apiKey = 'sk-test';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: null } }] }), { status: 200 }),
    );

    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow(
      'No response content from API',
    );
  });

  it('handles malformed JSON response', async () => {
    localStorage().store.apiKey = 'sk-test';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('not json', { status: 200 }),
    );

    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow();
  });

  it('handles network failure', async () => {
    localStorage().store.apiKey = 'sk-test';
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network error'));

    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow('Network error');
  });

  it('handles error text fetch failure on non-200 gracefully', async () => {
    localStorage().store.apiKey = 'sk-test';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 500,
      text: () => Promise.reject(new Error('cannot read')),
      json: () => Promise.resolve({}),
    } as any);

    await expect(callAI([{ role: 'user', content: 'Hi' }])).rejects.toThrow('500');
  });
});
