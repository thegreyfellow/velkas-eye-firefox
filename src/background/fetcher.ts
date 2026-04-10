import type { FetchedContent } from '../types/messages.js';

const YOUTUBE_REGEX = /youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/;
const MAX_CONTENT_LENGTH = 30000;
const BOILERPLATE_TAGS = ['nav', 'footer', 'header', 'script', 'style', 'noscript', 'svg', 'aside'];

function detectContentType(url: string): FetchedContent['contentType'] {
  const lower = url.toLowerCase();
  if (lower.includes('docs.') || lower.includes('developer.') || lower.includes('/docs/') || lower.includes('/api/')) {
    return 'documentation';
  }
  return 'article';
}

async function fetchYouTubeTranscript(videoId: string, url: string): Promise<FetchedContent> {
  const response = await fetch('https://www.youtube.com/youtubei/v1/player', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      videoId,
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20231219.04.00',
          hl: 'en',
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`YouTube API returned ${response.status}`);
  }

  const data = await response.json();
  const captionTracks =
    data?.captions?.playerCaptionsTracklistRenderer?.captionTracks;

  if (!captionTracks || captionTracks.length === 0) {
    throw new Error('No caption tracks found');
  }

  const captionUrl = captionTracks[0].baseUrl;
  const separator = captionUrl.includes('?') ? '&' : '?';
  const captionResponse = await fetch(`${captionUrl}${separator}fmt=json3`);

  if (!captionResponse.ok) {
    throw new Error(`Caption fetch returned ${captionResponse.status}`);
  }

  const captionData = await captionResponse.json();
  const events: any[] = captionData.events ?? [];
  const parts: string[] = [];

  for (const event of events) {
    if (!event.segs) continue;
    for (const seg of event.segs) {
      if (seg.utf8 && seg.utf8.trim()) {
        parts.push(seg.utf8);
      }
    }
  }

  const text = parts.join('').replace(/\n+/g, ' ').trim().slice(0, MAX_CONTENT_LENGTH);

  return { contentType: 'youtube', text, url };
}

async function fetchWebContent(url: string): Promise<FetchedContent> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Fetch returned ${response.status}`);
  }

  const html = await response.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  for (const tag of BOILERPLATE_TAGS) {
    const elements = doc.querySelectorAll(tag);
    elements.forEach((el) => el.remove());
  }

  const text = (doc.body?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CONTENT_LENGTH);
  const contentType = detectContentType(url);

  return { contentType, text, url };
}

export async function fetchContent(url: string): Promise<FetchedContent> {
  const ytMatch = url.match(YOUTUBE_REGEX);

  try {
    if (ytMatch) {
      return await fetchYouTubeTranscript(ytMatch[1], url);
    }
    return await fetchWebContent(url);
  } catch {
    return {
      contentType: 'unknown',
      text: '[Content could not be loaded for this page]',
      url,
    };
  }
}
