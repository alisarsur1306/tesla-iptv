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
}

/** YouTube search / popular, through our server (it holds the free API key and caches). */
export async function youtubeList(
  query: string,
  { region, lang, signal }: { region: string; lang: string; signal?: AbortSignal },
): Promise<ListedVideo[]> {
  const params = new URLSearchParams({ region, lang });
  const q = query.trim();
  if (q) params.set('q', q);
  const path = q ? './api/yt/search' : './api/yt/popular';
  try {
    const data = await requestJson<{ items?: ListedVideo[] }>(withKey(`${path}?${params}`), { timeoutMs: 15_000, signal });
    return Array.isArray(data?.items) ? data.items : [];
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
