import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import CategoryPicker from '@/components/CategoryPicker';
import ConnectionStatus from '@/components/ConnectionStatus';
import LanguageSelect from '@/components/LanguageSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AccessKeyError,
  getLiveCategories,
  getLiveCatalogue,
  getUnavailableIds,
  proxiedIcon,
  readChannelCache,
  writeChannelCache,
  type XtreamCategory,
  type XtreamCreds,
  type XtreamLiveStream,
} from '@/lib/xtream';
import { Clock3, Clapperboard, Loader2, LogOut, Play, Search, Star, Tv, X } from 'lucide-react';
import { useLocale } from '@/lib/locale';
import { browserStrings } from '@/lib/browserStrings';
import { servicesStrings } from '@/lib/servicesStrings';
import {
  ALL_ID, FAVORITES_ID, PAGE_SIZE, RECENT_ID, readBrowserView, resolveBrowserCategory,
  resolveRecentChannels, writeBrowserView,
} from '@/lib/browserView';

const FAVORITES_KEY = 'tesla-iptv:favorites';

function loadFavorites(): Set<number> {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as number[];
    return new Set(Array.isArray(arr) ? arr.filter((id) => Number.isSafeInteger(id) && id > 0) : []);
  } catch {
    return new Set();
  }
}

interface ChannelBrowserProps {
  creds: XtreamCreds;
  /** `list` is the currently filtered set, so the player can offer Next/Prev. */
  onPlay: (channel: XtreamLiveStream, list: XtreamLiveStream[]) => void;
  onLogout: () => void;
  onNeedKey: () => void;
  /** Opens YouTube / Twitch / … and the shortcuts to subscription services. */
  onOpenServices?: () => void;
  retryToken: number;
  recentIds?: number[];
}

export default function ChannelBrowser({ creds, onPlay, onLogout, onNeedKey, onOpenServices, retryToken, recentIds = [] }: ChannelBrowserProps) {
  const { locale } = useLocale();
  const t = browserStrings[locale];
  const direction = locale === 'en' ? 'ltr' : 'rtl';
  const gridRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Seeded from the browser cache so a repeat visit renders immediately instead of waiting on
  // a cold server. Lazy initialisers, so this costs one read and no extra effect.
  const seed = useState(() => readChannelCache())[0];
  const [categories, setCategories] = useState<XtreamCategory[]>(() => seed?.categories ?? []);
  const [streams, setStreams] = useState<XtreamLiveStream[]>(() => seed?.streams ?? []);
  const [loading, setLoading] = useState(() => !seed);
  const [catalogueReady, setCatalogueReady] = useState(Boolean(seed));
  const catalogueLoaded = useRef(Boolean(seed));
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(true);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  // Favourites is the right landing tab once there are some, and the wrong one before that:
  // a first run opened on an empty screen saying "No favorites yet" instead of channels.
  const [initialView] = useState(() => readBrowserView(loadFavorites().size > 0 ? FAVORITES_ID : ALL_ID));
  const [selectedCategory, setSelectedCategory] = useState(initialView.category);
  const [search, setSearch] = useState(initialView.search);
  const [visibleCount, setVisibleCount] = useState(initialView.visibleCount);
  const scrollTop = useRef(initialView.scrollTop);
  const restorePending = useRef(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [favorites, setFavorites] = useState<Set<number>>(() => loadFavorites());
  const [brokenIcons, setBrokenIcons] = useState<Set<number>>(new Set());
  // A bare spinner cannot be told apart from a hung one. Counting proves the app is alive and
  // makes "it is stuck" a number we can actually act on.
  const [elapsed, setElapsed] = useState(0);
  const [unavailable, setUnavailable] = useState<Set<number>>(new Set());

  // Loaded alongside the channels, and deliberately not awaited with them: an unavailable list
  // that fails to load should cost a hint, never the channel list.
  useEffect(() => {
    let cancelled = false;
    void getUnavailableIds().then((ids) => {
      if (!cancelled) setUnavailable(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [retryToken]);

  useEffect(() => {
    if (!loading) return;
    const started = Date.now();
    const id = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 250);
    return () => clearInterval(id);
  }, [loading, retryToken]);

  const activeCategory = resolveBrowserCategory(selectedCategory, categories.map((c) => String(c.category_id)), catalogueReady);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const cached = readChannelCache();
    Promise.all([getLiveCategories(creds).then(cats => {
      if (!cancelled && !seed) setCategories(cats);
      return cats;
    }), getLiveCatalogue(creds, { cached, signal: controller.signal, onPage: partial => {
      if (cancelled || cached) return;
      setStreams(partial);
      catalogueLoaded.current = true;
      setLoading(false);
    } })])
      .then(([cats, catalogue]) => {
        if (cancelled) return;
        setCategories(cats);
        setStreams(catalogue.streams);
        writeChannelCache(cats, catalogue.streams, catalogue.revision);
        catalogueLoaded.current = true;
        setCatalogueReady(true);
        setError(false);
        setLoading(false);
        setRefreshFailed(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof AccessKeyError) {
          setError(false);
          onNeedKey(); // ask for the key; saving it bumps retryToken and refires this effect
        } else if (!catalogueLoaded.current) {
          setError(true);
        }
        setRefreshFailed(true);
        // With a cached list on screen, a failed refresh is not worth replacing it with an
        // error page — the channels shown are still the real ones, just older.
        setLoading(false);
      }).finally(() => { if (!cancelled) setRefreshing(false); });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [creds, retryToken, onNeedKey, seed, refreshAttempt]);

  // Restore after the saved number of cards has rendered; do not overwrite the position with
  // the loading screen's zero-height layout. Native scroll bounds handle a shorter catalogue.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || !catalogueReady || loading || error) return;
    if (activeCategory !== selectedCategory) grid.scrollTop = 0;
    else if (restorePending.current) grid.scrollTop = initialView.scrollTop;
    scrollTop.current = grid.scrollTop;
    restorePending.current = false;
  }, [loading, error, catalogueReady, initialView.scrollTop, activeCategory, selectedCategory]);

  const saveView = useCallback(() => {
    if (!catalogueReady || restorePending.current) return;
    writeBrowserView({ category: activeCategory, search, visibleCount, scrollTop: scrollTop.current });
  }, [catalogueReady, activeCategory, search, visibleCount]);

  useEffect(() => {
    saveView();
    window.addEventListener('pagehide', saveView);
    return () => {
      if (saveTimer.current !== null) clearTimeout(saveTimer.current);
      window.removeEventListener('pagehide', saveView);
      saveView();
    };
  }, [saveView]);

  function rememberScroll() {
    scrollTop.current = gridRef.current?.scrollTop ?? 0;
    if (saveTimer.current !== null) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(saveView, 250);
  }

  function toggleFavorite(id: number) {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
      } catch {
        // Keep favourites usable for this visit even if browser storage is full.
      }
      return next;
    });
  }

  const categoryName = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of categories) m.set(String(c.category_id), c.category_name || '');
    return m;
  }, [categories]);

  const recent = useMemo(() => resolveRecentChannels(recentIds, streams), [recentIds, streams]);
  const lastChannel = recent[0];

  const filtered = useMemo(() => {
    let list = streams;
    if (activeCategory === FAVORITES_ID) {
      list = list.filter((s) => favorites.has(s.stream_id));
    } else if (activeCategory === RECENT_ID) {
      list = recent;
    } else if (activeCategory !== ALL_ID) {
      list = list.filter((s) => String(s.category_id) === activeCategory);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      // Match the group as well as the channel: with 5,000 channels, "sport" is far more often
      // "show me the sports groups" than "channels with sport in the name". Searching only names
      // made whole categories unreachable without knowing a channel in them by name.
      list = list.filter(
        (s) =>
          (s.name || '').toLowerCase().includes(q) ||
          (categoryName.get(String(s.category_id)) || '').toLowerCase().includes(q),
      );
    }
    return list;
  }, [streams, activeCategory, search, favorites, categoryName, recent]);

  const visible = filtered.slice(0, visibleCount);

  function selectCategory(id: string) {
    setSelectedCategory(id);
    // Selecting a group starts browsing that group; a previous search must not
    // silently hide all of its channels.
    setSearch('');
    setVisibleCount(PAGE_SIZE);
    scrollTop.current = 0;
    gridRef.current?.scrollTo({ top: 0 });
  }

  function updateSearch(value: string) {
    setSearch(value.slice(0, 128));
    setVisibleCount(PAGE_SIZE);
    scrollTop.current = 0;
    gridRef.current?.scrollTo({ top: 0 });
  }

  if (loading) {
    return (
      <div dir={direction} className="flex h-dvh flex-col items-center justify-center gap-6 bg-zinc-950 p-8 text-zinc-100">
        <LanguageSelect />
        <Loader2 className="size-16 animate-spin text-red-500" />
        <p role="status" className="text-2xl text-zinc-400">{t.loading} {elapsed}{t.seconds}</p>
        {/* The channel list is megabytes of JSON pulled through the upstream proxy, so a slow
            first load is normal. Say so before it reads as a hang. */}
        {elapsed >= 10 && (
          <p className="max-w-xl text-pretty text-center text-lg text-zinc-500">
            {t.coldStart}
          </p>
        )}
        {elapsed >= 45 && (
          <>
            <p className="max-w-xl text-pretty text-center text-lg text-amber-500">{t.stillWaiting}</p>
            <Button onClick={() => window.location.reload()} className="h-16 min-w-56 bg-zinc-800 text-xl hover:bg-zinc-700">
              {t.retry}
            </Button>
          </>
        )}
      </div>
    );
  }

  if (error) {
    return (
      <div dir={direction} className="flex h-dvh flex-col items-center justify-center gap-6 bg-zinc-950 p-8 text-zinc-100">
        <LanguageSelect />
        <p role="alert" className="max-w-xl text-pretty text-center text-2xl text-red-400">{t.failed}</p>
        <div className="w-full max-w-xl"><ConnectionStatus onNeedKey={onNeedKey} /></div>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <Button
            onClick={() => window.location.reload()}
            className="h-16 min-w-56 bg-red-600 text-xl hover:bg-red-500"
          >
            {t.retry}
          </Button>
          <Button onClick={onLogout} className="h-16 min-w-56 bg-zinc-800 text-xl hover:bg-zinc-700">
            <LogOut className="me-2 size-6" /> {t.backToLogin}
          </Button>
          {onOpenServices && (
            <Button onClick={onOpenServices} className="h-16 min-w-56 bg-zinc-800 text-xl hover:bg-zinc-700">
              <Clapperboard className="me-2 size-6" /> {servicesStrings[locale].services}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div dir={direction} className="flex h-dvh min-w-0 flex-col bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-zinc-800 px-4 py-4 sm:px-6">
        <Tv className="size-8 shrink-0 text-red-500" />
        <h1 className="text-2xl font-bold tracking-tight">Tesla IPTV</h1>
        <LanguageSelect />
        {onOpenServices && (
          <button onClick={onOpenServices}
            className="flex h-16 shrink-0 items-center gap-2 rounded-xl bg-red-600 px-5 text-xl font-semibold text-white hover:bg-red-500">
            <Clapperboard aria-hidden="true" className="size-6" /> {servicesStrings[locale].services}
          </button>
        )}
        <span className="hidden rounded-full bg-zinc-800 px-3 py-1.5 text-base tabular-nums text-zinc-300 xl:inline">
          {filtered.length.toLocaleString(locale)} / {streams.length.toLocaleString(locale)}
        </span>
        <div className="flex w-full items-center gap-3 sm:ms-auto sm:w-auto sm:min-w-0 sm:flex-1 sm:justify-end">
          <form className="relative min-w-0 flex-1 sm:max-w-md" onSubmit={(event) => {
            event.preventDefault();
            searchRef.current?.blur();
          }}>
            <Search className="absolute start-4 top-1/2 size-6 -translate-y-1/2 text-zinc-500" />
            <Input
              ref={searchRef}
              aria-label={t.search}
              enterKeyHint="search"
              maxLength={128}
              value={search}
              onChange={(e) => updateSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="h-16 w-full border-zinc-700 bg-zinc-900 ps-14 pe-16 text-xl md:text-xl"
            />
            {search && (
              <button type="button" aria-label={t.clearSearch} onClick={() => updateSearch('')}
                className="absolute end-1 top-1 flex size-14 items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800">
                <X className="size-7" />
              </button>
            )}
          </form>
          <Button
            onClick={onLogout}
            variant="outline"
            aria-label={t.logout}
            className="size-16 shrink-0 border-zinc-700 bg-transparent text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <LogOut className="size-7" />
          </Button>
        </div>
      </header>

      {refreshing && !seed && <p role="status" className="px-6 py-2 text-sm text-zinc-400">{t.loadingMore}</p>}
      {refreshFailed && <div className="flex items-center gap-3 px-6 py-2 text-sm text-zinc-400">
        <span role="status">{t.refreshFailed}</span>
        <Button variant="outline" className="min-h-11" onClick={() => { setRefreshing(true); setRefreshFailed(false); setRefreshAttempt(n => n + 1); }}>{t.retry}</Button>
      </div>}

      <ConnectionStatus onNeedKey={onNeedKey} />

      {/* Category chips */}
      <nav aria-label={t.filters} className="flex shrink-0 flex-wrap gap-3 border-b border-zinc-800 px-4 py-3 sm:px-6">
        <CategoryChip
          active={activeCategory === FAVORITES_ID}
          onClick={() => selectCategory(FAVORITES_ID)}
        >
          ★ {t.favorites} ({favorites.size})
        </CategoryChip>
        <CategoryChip active={activeCategory === ALL_ID} onClick={() => selectCategory(ALL_ID)}>
          {t.all}
        </CategoryChip>
        <CategoryChip active={activeCategory === RECENT_ID} onClick={() => selectCategory(RECENT_ID)}>
          <Clock3 aria-hidden="true" className="size-5" /> {t.recent}
        </CategoryChip>
        <CategoryPicker categories={categories} activeCategory={activeCategory} onSelect={selectCategory} />
      </nav>

      {/* Channel grid */}
      <main ref={gridRef} onScroll={rememberScroll} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
        {lastChannel && (
          <button
            onClick={() => onPlay(lastChannel, streams)}
            aria-label={`${t.continueWatching}: ${lastChannel.name}`}
            className="mb-4 flex min-h-16 w-full min-w-0 items-center gap-3 rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-start hover:bg-red-950/70"
          >
            <Play aria-hidden="true" className="size-6 shrink-0 text-red-400" />
            <span className="min-w-0 text-lg"><span className="text-zinc-400">{t.continueWatching}: </span><bdi className="break-words font-medium">{lastChannel.name}</bdi></span>
          </button>
        )}
        {visible.length === 0 ? (
          <div className="mt-24 flex flex-col items-center gap-6 text-center">
            <p role={refreshing && !catalogueReady ? 'status' : undefined} className="text-pretty text-2xl text-zinc-500">
              {refreshing && !catalogueReady ? t.loadingMore : search.trim() ? t.noSearch : activeCategory === FAVORITES_ID
                ? t.noFavorites : activeCategory === RECENT_ID ? t.noRecent : t.noChannels}
            </p>
            {search.trim() && (
              <Button onClick={() => updateSearch('')} className="h-16 min-w-56 bg-zinc-800 text-xl hover:bg-zinc-700">
                {t.clearSearch}
              </Button>
            )}
            {activeCategory !== ALL_ID && (
              <Button
                onClick={() => selectCategory(ALL_ID)}
                className="h-16 min-w-64 bg-red-600 text-xl font-semibold hover:bg-red-500"
              >
                {t.browseAll}
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {visible.map((ch) => {
                const icon = brokenIcons.has(ch.stream_id) ? null : proxiedIcon(ch.stream_icon);
                const isFav = favorites.has(ch.stream_id);
                const refused = unavailable.has(ch.stream_id);
                return (
                  <div
                    key={ch.stream_id}
                    className={`group relative flex items-center gap-3 rounded-xl border p-3 transition-colors ${
                      refused
                        ? 'border-zinc-900 bg-zinc-900/40 opacity-60'
                        : 'border-zinc-800 bg-zinc-900 hover:border-red-600/60 hover:bg-zinc-800 active:bg-zinc-800'
                    }`}
                  >
                    <button
                      onClick={() => onPlay(ch, filtered)}
                      aria-label={`${t.play} ${ch.name}`}
                      title={ch.name}
                      className="flex min-h-16 min-w-0 flex-1 items-center gap-3 text-start"
                    >
                      {icon ? (
                        <img
                          src={icon}
                          alt=""
                          loading="lazy"
                          onError={() =>
                            setBrokenIcons((prev) => new Set(prev).add(ch.stream_id))
                          }
                          className="size-12 shrink-0 rounded-lg bg-zinc-800 object-contain p-0.5"
                        />
                      ) : (
                        <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-xl font-bold text-zinc-500">
                          {(ch.name || '?').trim().charAt(0)}
                        </div>
                      )}
                      {/* The logo was 80px and the name was clamped to two lines, so a long name
                          lost its end — exactly the part that distinguishes one feed of a channel
                          from another. The logo is decoration; the name is the thing being picked. */}
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span
                          dir="auto"
                          className="line-clamp-3 text-pretty text-lg font-medium leading-tight"
                        >
                          {ch.name}
                        </span>
                        {refused ? (
                          <span className="truncate text-sm text-amber-500">
                            {t.unavailable}
                          </span>
                        ) : (
                          categoryName.get(String(ch.category_id)) && (
                            <span dir="auto" className="truncate text-sm text-zinc-400">
                              {categoryName.get(String(ch.category_id))}
                            </span>
                          )
                        )}
                      </span>
                    </button>
                    <button
                      onClick={() => toggleFavorite(ch.stream_id)}
                      aria-label={isFav ? t.removeFavorite : t.addFavorite}
                      aria-pressed={isFav}
                      className="flex size-14 shrink-0 items-center justify-center rounded-full hover:bg-zinc-700 active:bg-zinc-700"
                    >
                      <Star
                        className={`size-7 ${isFav ? 'fill-amber-400 text-amber-400' : 'text-zinc-400'}`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
            {filtered.length > visibleCount && (
              <div className="mt-8 flex justify-center pb-8">
                <Button
                  onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                  className="h-16 min-w-72 bg-zinc-800 text-xl tabular-nums hover:bg-zinc-700"
                >
                  {t.more} ({(filtered.length - visibleCount).toLocaleString(locale)} {t.remaining})
                </Button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function CategoryChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-16 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-5 text-xl font-medium transition-colors ${
        active
          ? 'bg-red-600 text-white'
          : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}
