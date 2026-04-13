import type { FetchedContent } from '../types/messages.js';

const YOUTUBE_REGEX = /youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/;
const MAX_CONTENT_LENGTH = 30000;
const BOILERPLATE_TAGS = ['nav', 'footer', 'header', 'script', 'style', 'noscript', 'svg', 'aside'];

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0',
  'Accept-Language': 'en-US,en;q=0.9',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

const INNERTUBE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)',
};

function detectContentType(url: string): FetchedContent['contentType'] {
  const lower = url.toLowerCase();
  if (lower.includes('docs.') || lower.includes('developer.') || lower.includes('/docs/') || lower.includes('/api/')) {
    return 'documentation';
  }
  return 'article';
}

async function fetchWithRetry(input: string, init?: RequestInit, retries = 2): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const response = await fetch(input, init);
    if (response.ok || attempt === retries) return response;
    if (response.status === 429 && attempt < retries) {
      await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
      continue;
    }
    return response;
  }
  throw new Error('Max retries exceeded');
}

function pickCaptionTrack(tracks: any[]): any {
  const enManual = tracks.find((t: any) => t.languageCode === 'en' && t.kind !== 'asr');
  if (enManual) return enManual;
  const enAny = tracks.find((t: any) => t.languageCode === 'en');
  if (enAny) return enAny;
  const manual = tracks.find((t: any) => t.kind !== 'asr');
  if (manual) return manual;
  return tracks[0];
}

function parseCaptionXml(xml: string): string {
  const parts: string[] = [];
  const pRegex = /<p\s+t="(\d+)"\s+d="(\d+)"[^>]*>([\s\S]*?)<\/p>/g;
  let match;
  while ((match = pRegex.exec(xml)) !== null) {
    const inner = match[3];
    let text = '';
    const sRegex = /<s[^>]*>([^<]*)<\/s>/g;
    let sMatch;
    while ((sMatch = sRegex.exec(inner)) !== null) {
      text += sMatch[1];
    }
    if (!text) {
      text = inner.replace(/<[^>]+>/g, '');
    }
    text = text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&apos;/g, "'")
      .trim();
    if (text) parts.push(text);
  }

  if (parts.length > 0) {
    return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CONTENT_LENGTH);
  }

  const textRegex = /<text[^>]*>([^<]*)<\/text>/g;
  while ((match = textRegex.exec(xml)) !== null) {
    const text = match[1]
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
    if (text) parts.push(text);
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CONTENT_LENGTH);
}

function parseCaptionJson(captionData: any): string {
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

  return parts.join('').replace(/\n+/g, ' ').trim().slice(0, MAX_CONTENT_LENGTH);
}

async function fetchCaptionText(captionUrl: string): Promise<string> {
  const separator = captionUrl.includes('?') ? '&' : '?';
  const response = await fetchWithRetry(`${captionUrl}${separator}fmt=srv3`, {
    headers: BROWSER_HEADERS,
  });

  if (!response.ok) {
    throw new Error(`Caption fetch returned ${response.status}`);
  }

  const body = await response.text();

  if (body.trim().startsWith('<')) {
    return parseCaptionXml(body);
  }

  const json = JSON.parse(body);
  return parseCaptionJson(json);
}

async function fetchTranscriptViaInnertube(videoId: string): Promise<string> {
  const response = await fetchWithRetry('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: INNERTUBE_HEADERS,
    body: JSON.stringify({
      videoId,
      context: {
        client: {
          clientName: 'ANDROID',
          clientVersion: '20.10.38',
          androidSdkVersion: 30,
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

  const track = pickCaptionTrack(captionTracks);
  return fetchCaptionText(track.baseUrl);
}

async function fetchTranscriptViaScraping(videoId: string): Promise<string> {
  const response = await fetchWithRetry(`https://www.youtube.com/watch?v=${videoId}`, {
    headers: BROWSER_HEADERS,
  });

  if (!response.ok) {
    throw new Error(`YouTube page fetch returned ${response.status}`);
  }

  const html = await response.text();

  if (html.includes('class="g-recaptcha"') || html.includes('We\'re sorry')) {
    throw new Error('YouTube bot detection triggered');
  }

  const match = html.match(/"captionTracks":\s*(\[.*?\])/);
  if (!match) {
    throw new Error('No captionTracks found in page HTML');
  }

  let tracks: any[];
  try {
    tracks = JSON.parse(match[1]);
  } catch {
    throw new Error('Failed to parse captionTracks from page HTML');
  }

  if (!tracks || tracks.length === 0) {
    throw new Error('Empty captionTracks in page HTML');
  }

  const track = pickCaptionTrack(tracks);
  return fetchCaptionText(track.baseUrl);
}

async function fetchYouTubeTranscript(videoId: string, url: string): Promise<FetchedContent> {
  try {
    const text = await fetchTranscriptViaInnertube(videoId);
    return { contentType: 'youtube', text, url };
  } catch {}

  try {
    const text = await fetchTranscriptViaScraping(videoId);
    return { contentType: 'youtube', text, url };
  } catch {}

  return { contentType: 'youtube', text: '', url };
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
      const result = await fetchYouTubeTranscript(ytMatch[1], url);
      if (result.text) return result;
      const webResult = await fetchWebContent(url);
      return webResult;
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
