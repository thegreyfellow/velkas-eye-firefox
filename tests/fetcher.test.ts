// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('fetcher', () => {
  let fetchContent: typeof import('../src/background/fetcher.js').fetchContent;

  beforeEach(async () => {
    vi.restoreAllMocks();
    fetchContent = (await import('../src/background/fetcher.js')).fetchContent;
  });

  describe('generic web path', () => {
    it('fetches and extracts text from an HTML page', async () => {
      const html = `
        <html><body>
          <p>This is the main content of the page.</p>
        </body></html>
      `;
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } }),
      );

      const result = await fetchContent('https://example.com/article');
      expect(result.contentType).toBe('article');
      expect(result.text).toContain('main content');
      expect(result.url).toBe('https://example.com/article');
    });

    it('strips boilerplate elements (nav, footer, header, script, style)', async () => {
      const html = `
        <html><body>
          <nav>Navigation links</nav>
          <header>Site header</header>
          <script>var x = 1;</script>
          <style>.cls { color: red; }</style>
          <footer>Footer info</footer>
          <noscript>Enable JS</noscript>
          <svg><circle/></svg>
          <p>Keep this content</p>
        </body></html>
      `;
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(html, { status: 200 }),
      );

      const result = await fetchContent('https://example.com/page');
      expect(result.text).not.toContain('Navigation links');
      expect(result.text).not.toContain('Site header');
      expect(result.text).not.toContain('Footer info');
      expect(result.text).not.toContain('var x');
      expect(result.text).not.toContain('color: red');
      expect(result.text).not.toContain('Enable JS');
      expect(result.text).toContain('Keep this content');
    });

    it('detects documentation content type from docs. subdomain', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<html><body>Docs</body></html>', { status: 200 }),
      );

      const result = await fetchContent('https://docs.example.com/guide');
      expect(result.contentType).toBe('documentation');
    });

    it('detects documentation content type from /docs/ path', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<html><body>Docs</body></html>', { status: 200 }),
      );

      const result = await fetchContent('https://example.com/docs/getting-started');
      expect(result.contentType).toBe('documentation');
    });

    it('detects documentation content type from /api/ path', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<html><body>API ref</body></html>', { status: 200 }),
      );

      const result = await fetchContent('https://example.com/api/endpoints');
      expect(result.contentType).toBe('documentation');
    });

    it('detects documentation content type from developer. subdomain', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<html><body>Dev portal</body></html>', { status: 200 }),
      );

      const result = await fetchContent('https://developer.mozilla.org/en-US/docs');
      expect(result.contentType).toBe('documentation');
    });

    it('returns article content type for regular URLs', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('<html><body>Blog post</body></html>', { status: 200 }),
      );

      const result = await fetchContent('https://blog.example.com/post/123');
      expect(result.contentType).toBe('article');
    });

    it('truncates text to 30000 characters', async () => {
      const longText = 'A'.repeat(50000);
      const html = `<html><body><p>${longText}</p></body></html>`;
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(html, { status: 200 }),
      );

      const result = await fetchContent('https://example.com/long');
      expect(result.text.length).toBeLessThanOrEqual(30000);
    });

    it('returns unknown content type on fetch failure', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network error'));

      const result = await fetchContent('https://example.com/down');
      expect(result.contentType).toBe('unknown');
      expect(result.text).toBe('[Content could not be loaded for this page]');
      expect(result.url).toBe('https://example.com/down');
    });

    it('returns unknown content type on HTTP error', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('Forbidden', { status: 403 }),
      );

      const result = await fetchContent('https://example.com/forbidden');
      expect(result.contentType).toBe('unknown');
      expect(result.text).toBe('[Content could not be loaded for this page]');
    });
  });

  describe('YouTube path', () => {
    const youtubeUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const mockInnertubeResponse = {
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            {
              baseUrl: 'https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=en',
            },
          ],
        },
      },
    };

    const mockCaptionJson3 = {
      events: [
        { segs: [{ utf8: 'Hello ' }, { utf8: 'world' }] },
        { segs: [{ utf8: ' this is a transcript' }] },
        { segs: [{ utf8: '\n' }] },
        { segs: [{ utf8: 'More content here' }] },
      ],
    };

    it('extracts YouTube transcript via Innertube API', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      fetchSpy.mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockInnertubeResponse), { status: 200 }),
          );
        }
        if (url.includes('timedtext') || url.includes('fmt=json3')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockCaptionJson3), { status: 200 }),
          );
        }
        return Promise.resolve(new Response('not found', { status: 404 }));
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.contentType).toBe('youtube');
      expect(result.text).toContain('Hello world');
      expect(result.text).toContain('this is a transcript');
      expect(result.text).toContain('More content here');
      expect(result.url).toBe(youtubeUrl);
    });

    it('sends correct POST body to Innertube API', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input: any, init?: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          const body = JSON.parse(init?.body ?? '{}');
          expect(body.videoId).toBe('dQw4w9WgXcQ');
          expect(body.context.client.clientName).toBe('ANDROID');
          return Promise.resolve(
            new Response(JSON.stringify(mockInnertubeResponse), { status: 200 }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify(mockCaptionJson3), { status: 200 }),
        );
      });

      await fetchContent(youtubeUrl);
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    it('handles & separator for caption URL with existing query params', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify({
              captions: {
                playerCaptionsTracklistRenderer: {
                  captionTracks: [{
                    baseUrl: 'https://www.youtube.com/api/timedtext?v=abc&lang=en',
                  }],
                },
              },
            }), { status: 200 }),
          );
        }
        if (url.includes('timedtext')) {
          expect(url).toContain('&fmt=srv3');
          return Promise.resolve(
            new Response(JSON.stringify(mockCaptionJson3), { status: 200 }),
          );
        }
        return Promise.resolve(new Response('', { status: 404 }));
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.contentType).toBe('youtube');
    });

    it('uses ? separator for caption URL without query params', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify({
              captions: {
                playerCaptionsTracklistRenderer: {
                  captionTracks: [{
                    baseUrl: 'https://www.youtube.com/api/timedtext',
                  }],
                },
              },
            }), { status: 200 }),
          );
        }
        if (url.includes('timedtext')) {
          expect(url).toContain('?fmt=srv3');
          return Promise.resolve(
            new Response(JSON.stringify(mockCaptionJson3), { status: 200 }),
          );
        }
        return Promise.resolve(new Response('', { status: 404 }));
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.contentType).toBe('youtube');
    });

    it('skips empty/whitespace-only segments', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockInnertubeResponse), { status: 200 }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({
            events: [
              { segs: [{ utf8: '  ' }, { utf8: '' }, { utf8: '\n' }] },
              { segs: [{ utf8: 'actual content' }] },
            ],
          }), { status: 200 }),
        );
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.text).toContain('actual content');
    });

    it('flattens newline segments into spaces', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockInnertubeResponse), { status: 200 }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({
            events: [
              { segs: [{ utf8: 'line one\n\n\nline two' }] },
            ],
          }), { status: 200 }),
        );
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.text).not.toContain('\n');
      expect(result.text).toContain('line one');
      expect(result.text).toContain('line two');
    });

    it('handles events without segs gracefully', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockInnertubeResponse), { status: 200 }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({
            events: [
              { tStartMs: 1000 },
              { segs: [{ utf8: 'valid' }] },
              { dDurMs: 500 },
            ],
          }), { status: 200 }),
        );
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.text).toContain('valid');
    });

    it('falls back to unknown when YouTube API returns error', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response('Not Found', { status: 404 }),
      );

      const result = await fetchContent(youtubeUrl);
      expect(result.contentType).toBe('unknown');
      expect(result.text).toBe('[Content could not be loaded for this page]');
    });

    it('falls back to web content when no caption tracks exist', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify({
              captions: {
                playerCaptionsTracklistRenderer: {
                  captionTracks: [],
                },
              },
            }), { status: 200 }),
          );
        }
        return Promise.resolve(new Response('<html><body>Some video page</body></html>', { status: 200 }));
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.contentType).toBe('article');
    });

    it('falls back to unknown when captions field is missing entirely', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ playabilityStatus: { status: 'OK' } }), { status: 200 }),
      );

      const result = await fetchContent(youtubeUrl);
      expect(result.contentType).toBe('unknown');
    });

    it('handles caption fetch failure gracefully', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockInnertubeResponse), { status: 200 }),
          );
        }
        return Promise.resolve(new Response('Forbidden', { status: 403 }));
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.contentType).toBe('unknown');
    });

    it('truncates long transcripts to 30000 chars', async () => {
      const longSeg = 'A'.repeat(5000);
      const manyEvents = Array.from({ length: 10 }, () => ({
        segs: [{ utf8: longSeg }],
      }));

      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockInnertubeResponse), { status: 200 }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ events: manyEvents }), { status: 200 }),
        );
      });

      const result = await fetchContent(youtubeUrl);
      expect(result.text.length).toBeLessThanOrEqual(30000);
    });

    it('recognizes YouTube URLs with various formats', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input: any) => {
        const url = typeof input === 'string' ? input : input.url;
        if (url.includes('youtubei/v1/player')) {
          return Promise.resolve(
            new Response(JSON.stringify(mockInnertubeResponse), { status: 200 }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify(mockCaptionJson3), { status: 200 }),
        );
      });

      const result = await fetchContent('https://www.youtube.com/watch?v=abc12345678');
      expect(result.contentType).toBe('youtube');
    });
  });
});
