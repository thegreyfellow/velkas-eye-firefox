import { describe, it, expect } from 'vitest';
import { buildSystemPrompt } from '../src/background/promptBuilder.js';
import type { FetchedContent } from '../src/types/messages.js';

describe('buildSystemPrompt', () => {
  it('includes the URL', () => {
    const content: FetchedContent = {
      contentType: 'article',
      text: 'Hello world',
      url: 'https://example.com/article',
    };
    const prompt = buildSystemPrompt(content);
    expect(prompt).toContain('https://example.com/article');
  });

  it('includes the content type', () => {
    const content: FetchedContent = {
      contentType: 'youtube',
      text: 'Transcript here',
      url: 'https://youtube.com/watch?v=abc12345678',
    };
    const prompt = buildSystemPrompt(content);
    expect(prompt).toContain('Content type: youtube');
  });

  it('includes the page text', () => {
    const content: FetchedContent = {
      contentType: 'article',
      text: 'This is the article body text.',
      url: 'https://example.com',
    };
    const prompt = buildSystemPrompt(content);
    expect(prompt).toContain('This is the article body text.');
  });

  it('includes the summary instruction', () => {
    const content: FetchedContent = {
      contentType: 'article',
      text: 'text',
      url: 'https://example.com',
    };
    const prompt = buildSystemPrompt(content);
    expect(prompt).toContain('concise summary');
    expect(prompt).toContain('answer any user questions');
  });

  it('starts with the system role description', () => {
    const content: FetchedContent = {
      contentType: 'article',
      text: 'text',
      url: 'https://example.com',
    };
    const prompt = buildSystemPrompt(content);
    expect(prompt.startsWith('You are a helpful assistant')).toBe(true);
  });

  it('handles empty text gracefully', () => {
    const content: FetchedContent = {
      contentType: 'unknown',
      text: '',
      url: 'https://example.com',
    };
    const prompt = buildSystemPrompt(content);
    expect(prompt).toContain('Content type: unknown');
    expect(typeof prompt).toBe('string');
  });

  it('handles documentation content type', () => {
    const content: FetchedContent = {
      contentType: 'documentation',
      text: 'API reference',
      url: 'https://docs.example.com',
    };
    const prompt = buildSystemPrompt(content);
    expect(prompt).toContain('Content type: documentation');
  });

  it('places text between the metadata and instructions', () => {
    const content: FetchedContent = {
      contentType: 'article',
      text: 'BODY CONTENT',
      url: 'https://example.com',
    };
    const prompt = buildSystemPrompt(content);
    const textIndex = prompt.indexOf('BODY CONTENT');
    const instructionIndex = prompt.indexOf('concise summary');
    expect(textIndex).toBeLessThan(instructionIndex);
    expect(textIndex).toBeGreaterThan(prompt.indexOf('Content type:'));
  });
});
