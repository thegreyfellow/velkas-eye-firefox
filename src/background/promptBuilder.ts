import type { FetchedContent } from '../types/messages.js';

export function buildSystemPrompt(content: FetchedContent): string {
  const now = new Date().toISOString();

  return [
    'You are a helpful assistant analyzing web content.',
    `Current date and time: ${now}`,
    `The current page is: ${content.url}`,
    `Content type: ${content.contentType}`,
    '',
    content.text,
    '',
    'Your first response must be a concise summary of the content above.',
    'After summarizing, answer any user questions about the content.',
  ].join('\n');
}
