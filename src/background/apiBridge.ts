import type { ChatMessage } from '../types/messages.js';
import { DEFAULT_SETTINGS } from '../types/messages.js';

export async function callAI(messages: ChatMessage[]): Promise<string> {
  const stored = await browser.storage.local.get(['apiKey', 'baseUrl', 'model']);
  const apiKey = (stored.apiKey as string) || DEFAULT_SETTINGS.apiKey;
  const baseUrl = (stored.baseUrl as string) || DEFAULT_SETTINGS.baseUrl;
  const model = (stored.model as string) || DEFAULT_SETTINGS.model;

  if (!apiKey) {
    throw new Error('API key not configured. Open settings to set it.');
  }

  if (!baseUrl) {
    throw new Error('Base URL not configured. Open settings to set it.');
  }

  if (!model) {
    throw new Error('Model not configured. Open settings to set it.');
  }

  const endpoint = `${baseUrl}/chat/completions`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model, messages }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`API returned ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const reply: string | undefined = data?.choices?.[0]?.message?.content;

  if (!reply) {
    throw new Error('No response content from API');
  }

  return reply;
}
