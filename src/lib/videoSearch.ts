import { requestJson, HttpError } from '@/lib/request';
import { withKey } from '@/lib/xtream';
import type { VideoItem } from '@/lib/streaming';

export type SearchFailure = 'notConfigured' | 'dailyLimit' | 'needKey' | 'failed';

export class VideoSearchError extends Error {
  readonly reason: SearchFailure;
  constructor(reason: SearchFailure) {
    super(reason);
    this.name = 'VideoSearchError';
    this.reason = reason;
  }
}

export interface ListedVideo extends VideoItem {
  live?: boolean;
  short?: boolean;
}

export interface YouTubeChannel {
  id: string;
  title: string;
  thumbnail?: string;
  description?: string;
}

export interface YouTubeSection {
  id: 'trending' | 'music' | 'gaming' | 'sports' | 'news' | 'kids' | 'shorts';
  items: ListedVideo[];
}

/** Our server holds the free API key and caches every answer; the browser only asks it. */
async function youtubeApi<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  try {
    return await requestJson<T>(withKey(`./api/yt/${path}?${new URLSearchParams(params)}`), { timeoutMs: 20_000, signal });
  } catch (error) {
    if (error instanceof HttpError) {
      if (error.status === 503) throw new VideoSearchError('notConfigured');
      if (error.status === 429) throw new VideoSearchError('dailyLimit');
      if (error.status === 403) throw new VideoSearchError('needKey');
    }
    if (signal?.aborted) throw error;
    throw new VideoSearchError('failed');
  }
}

export async function youtubeHome(region: string, lang: string, signal?: AbortSignal): Promise<{ sections: YouTubeSection[]; partial: boolean }> {
  const data = await youtubeApi<{ sections?: YouTubeSection[]; partial?: boolean }>('home', { region, lang }, signal);
  return { sections: Array.isArray(data?.sections) ? data.sections : [], partial: Boolean(data?.partial) };
}

export async function youtubeSearch(q: string, region: string, lang: string, signal?: AbortSignal): Promise<{ items: ListedVideo[]; channels: YouTubeChannel[] }> {
  const data = await youtubeApi<{ items?: ListedVideo[]; channels?: YouTubeChannel[] }>('search', { q, region, lang }, signal);
  return { items: Array.isArray(data?.items) ? data.items : [], channels: Array.isArray(data?.channels) ? data.channels : [] };
}

export async function youtubeChannel(id: string, signal?: AbortSignal): Promise<{ channel: YouTubeChannel; items: ListedVideo[] }> {
  const data = await youtubeApi<{ channel: YouTubeChannel; items?: ListedVideo[] }>('channel', { id }, signal);
  if (!data?.channel) throw new VideoSearchError('failed');
  return { channel: data.channel, items: Array.isArray(data.items) ? data.items : [] };
}

interface DailymotionVideo {
  id?: string;
  title?: string;
  'owner.screenname'?: string;
  thumbnail_360_url?: string;
  onair?: boolean;
}

/** Dailymotion's public Data API: no key, CORS-enabled, so the browser asks it directly. */
export async function dailymotionList(query: string, { signal }: { signal?: AbortSignal } = {}): Promise<ListedVideo[]> {
  const params = new URLSearchParams({
    fields: 'id,title,owner.screenname,thumbnail_360_url,onair',
    limit: '24',
    family_filter: 'true',
  });
  const q = query.trim();
  if (q) params.set('search', q);
  else params.set('sort', 'trending');
  try {
    const data = await requestJson<{ list?: DailymotionVideo[] }>(`https://api.dailymotion.com/videos?${params}`, { timeoutMs: 15_000, signal });
    return (Array.isArray(data?.list) ? data.list : [])
      .filter((v): v is DailymotionVideo & { id: string } => typeof v.id === 'string' && /^x[0-9a-z]{4,10}$/i.test(v.id))
      .map(v => ({
        service: 'dailymotion' as const,
        kind: 'video' as const,
        id: v.id,
        title: String(v.title || ''),
        channel: v['owner.screenname'] || undefined,
        thumbnail: v.thumbnail_360_url || undefined,
        live: Boolean(v.onair),
      }));
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new VideoSearchError('failed');
  }
}
