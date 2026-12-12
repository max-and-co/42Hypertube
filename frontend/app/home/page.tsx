"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import "./library.css";
import { useLanguage } from "../i18n/LanguageContext";
import { getSessionUser, type SessionUser } from "../lib/api";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import FilterPills, { DEFAULT_FILTERS, type Filters } from "./Filters";
import FilmCard, { type DiscoverMovie } from "./FilmCard";
import ContinueRow from "./ContinueRow";

type DiscoverResponse = {
  page: number;
  has_more: boolean;
  next_cursor?: string | null;
  sources?: string[];
  warning?: string | null;
  results: DiscoverMovie[];
};

// Invalid values are caught here, before any request: a 422 from the API
// would print an error in the browser console.
function filterError(f: Filters, t: (key: string) => string): string | null {
  const year = (v: string) => /^\d{4}$/.test(v) && Number(v) >= 1870 && Number(v) <= 2100;
  if (f.yearMin && !year(f.yearMin)) return t("home.invalid-year");
  if (f.yearMax && !year(f.yearMax)) return t("home.invalid-year");
  if (f.yearMin && f.yearMax && Number(f.yearMin) > Number(f.yearMax)) return t("home.invalid-range");
  if (f.imdbMin && !(/^\d{1,2}(\.\d)?$/.test(f.imdbMin) && Number(f.imdbMin) <= 10)) return t("home.invalid-rating");
  if (f.query.length > 100 || f.genre.length > 50) return t("home.invalid-text");
  return null;
}

export default function Home() {
  const { t } = useLanguage();

  const [user, setUser] = useState<SessionUser | null>(null);

  // `draft` is what the controls show; `applied` is what was last searched.
  const [draft, setDraft] = useState<Filters>(DEFAULT_FILTERS);
  const [applied, setApplied] = useState<Filters>(DEFAULT_FILTERS);
  const [formError, setFormError] = useState<string | null>(null);

  const [movies, setMovies] = useState<DiscoverMovie[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingInitial, setIsLoadingInitial] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);

  const router = useRouter();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  // Sorted by name or year, the server merges both sources itself and says
  // where the next page starts.
  const nextCursor = useRef<string | null>(null);

  const effectiveSort = applied.query.trim() && applied.sortBy === "downloads"
    ? { sortBy: "title", sortDir: "asc" }
    : { sortBy: applied.sortBy, sortDir: applied.sortDir };

  const fetchMovies = useCallback(
    async (targetPage: number, reset: boolean) => {
      // Only the latest request may update the grid, so a slow earlier
      // answer cannot overwrite newer results.
      const id = ++requestId.current;
      if (reset) setIsLoadingInitial(true);
      else setIsLoadingMore(true);
      setSearchFailed(false);

      const params = new URLSearchParams({
        q: applied.query.trim(),
        page: String(targetPage),
        limit: "24",
        source: applied.source,
        sort_by: applied.sortBy,
        sort_dir: applied.sortDir,
      });
      if (applied.genre.trim()) params.set("genre", applied.genre.trim());
      if (applied.yearMin) params.set("year_min", applied.yearMin);
      if (applied.yearMax) params.set("year_max", applied.yearMax);
      if (applied.imdbMin) params.set("imdb_min", applied.imdbMin);
      if (!reset && nextCursor.current) params.set("cursor", nextCursor.current);

      try {
        const res = await fetch(`/api/movies/discover?${params.toString()}`);
        if (!res.ok) throw new Error();
        const data = (await res.json()) as DiscoverResponse;
        if (id !== requestId.current) return;

        const incoming = Array.isArray(data.results) ? data.results : [];
        setWarning(data.warning || null);
        // archive.org often holds several uploads of one film: show it once.
        setMovies((prev) => {
          const known = new Set<string>();
          const fresh = (m: DiscoverMovie) => {
            const keys = [`${m.source}:${m.id}`, `${m.title.trim().toLowerCase()}|${m.year ?? ""}`];
            if (keys.some((k) => known.has(k))) return false;
            keys.forEach((k) => known.add(k));
            return true;
          };
          return [...(reset ? [] : prev), ...incoming].filter(fresh);
        });
        nextCursor.current = data.next_cursor ?? null;
        setPage(targetPage);
        setHasMore(Boolean(data.has_more));
      } catch {
        if (id !== requestId.current) return;
        setSearchFailed(true);
        if (reset) {
          setMovies([]);
          setHasMore(false);
        }
      } finally {
        if (id === requestId.current) {
          setIsLoadingInitial(false);
          setIsLoadingMore(false);
        }
      }
    },
    [applied]
  );

  useEffect(() => {
    getSessionUser().then((found) => {
      if (found) setUser(found);
      else router.replace("/login");
    });
  }, [router]);

  const signedIn = user !== null;
  useEffect(() => {
    if (signedIn) fetchMovies(1, true);
  }, [signedIn, fetchMovies]);

  // Infinite scroll: a marker under the grid loads the next page when it comes
  // into view. The observer is recreated after each page, and a new observer
  // reports at once if the marker is still visible - so a page that filters
  // left short keeps loading until the screen is full or the source ends.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return;
        if (!hasMore || isLoadingInitial || isLoadingMore) return;
        fetchMovies(page + 1, false);
      },
      { rootMargin: "250px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [page, hasMore, isLoadingInitial, isLoadingMore, fetchMovies]);

  // Ratings are attached per page, so the IMDb order is applied to everything
  // loaded so far, not only within each page.
  const displayed = useMemo(() => {
    if (effectiveSort.sortBy !== "imdb_rating") return movies;
    const dir = effectiveSort.sortDir === "asc" ? 1 : -1;
    const rated = movies.filter((m) => m.imdb_rating !== null);
    const unrated = movies.filter((m) => m.imdb_rating === null);
    return [...rated.sort((a, b) => dir * ((a.imdb_rating ?? 0) - (b.imdb_rating ?? 0))), ...unrated];
  }, [movies, effectiveSort.sortBy, effectiveSort.sortDir]);

  const apply = (next: Filters): boolean => {
    const invalid = filterError(next, t);
    setFormError(invalid);
    if (invalid) return false;
    setApplied({ ...next, query: next.query.trim() });
    return true;
  };

  const handleClearFilters = () => {
    const cleared = { ...DEFAULT_FILTERS, query: draft.query };
    setDraft(cleared);
    apply(cleared);
  };

  const handleToggleWatched = async (movie: DiscoverMovie) => {
    const key = `${movie.source}:${movie.id}`;
    setMovies((prev) => prev.map((m) => (`${m.source}:${m.id}` === key ? { ...m, watched: !m.watched } : m)));

    try {
      const res = await fetch(`/api/movies/${encodeURIComponent(movie.id)}/watched-toggle?source=${encodeURIComponent(movie.source)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ watched: !movie.watched }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setMovies((prev) => prev.map((m) => (`${m.source}:${m.id}` === key ? { ...m, watched: movie.watched } : m)));
    }
  };

  const setField = (field: keyof Filters, value: string) => setDraft((prev) => ({ ...prev, [field]: value }));

  const discardTyped = () => {
    setDraft((prev) => ({ ...prev, yearMin: applied.yearMin, yearMax: applied.yearMax, imdbMin: applied.imdbMin }));
    setFormError(null);
  };

  // A choice in a list applies at once, like a select would be expected to.
  const setChoice = (field: keyof Filters, value: string) => {
    const next = { ...draft, [field]: value };
    setDraft(next);
    apply(next);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    apply(draft);
  };

  if (!user) return null;

  return (
    <div className="shell">
      <SiteHeader viewer={user}>
        <form className="search" role="search" onSubmit={submit}>
          <input
            type="search"
            value={draft.query}
            onChange={(e) => setField("query", e.target.value)}
            maxLength={100}
            placeholder={t("home.search-placeholder")}
            aria-label={t("home.search-placeholder")}
            data-testid="search-input"
          />
          <button type="submit" aria-label={t("home.search")} data-testid="search-submit">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.8-3.8" />
            </svg>
          </button>
        </form>
      </SiteHeader>

      <main className="library">
        <div className="page-head">
          <h1>{applied.query ? `\u201c${applied.query}\u201d` : t("home.programme")}</h1>
          <p>{applied.query ? t("home.results-lede") : t("home.programme-lede")}</p>
        </div>

        {/* Only on the plain programme: a search or a filter is about something else. */}
        {JSON.stringify(applied) === JSON.stringify(DEFAULT_FILTERS) && <ContinueRow />}

        <FilterPills
          draft={draft}
          applied={applied}
          error={formError}
          onType={setField}
          onChoose={setChoice}
          onApply={() => apply(draft)}
          onReset={handleClearFilters}
          onDiscard={discardTyped}
        />

        {warning && <p className="notice notice--ok mt-4">{warning}</p>}
        {searchFailed && <p className="notice mt-4" role="alert">{t("home.search-failed")}</p>}

        <section className="library__results" aria-busy={isLoadingInitial}>
          <p className="status-line library__count" role="status">
            {isLoadingInitial ? (
              <>
                <span className="dot dot--busy" aria-hidden="true" />
                {t("home.loading")}
              </>
            ) : (
              displayed.length > 0 && (
                <>
                  <strong>{displayed.length}</strong>
                  {t("home.count")}
                </>
              )
            )}
          </p>

          {!isLoadingInitial && !searchFailed && displayed.length === 0 && !hasMore && (
            <div className="library__empty" data-testid="no-results">
              <h2>{t("home.no-results-title")}</h2>
              <p>{t("home.no-results")}</p>
            </div>
          )}

          {isLoadingInitial && displayed.length === 0 && (
            <div className="film-grid" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => (
                <div key={i} className="film film--ghost">
                  <span className="plate" />
                </div>
              ))}
            </div>
          )}

          <div className="film-grid" data-testid="movie-grid">
            {displayed.map((movie) => (
              <FilmCard key={`${movie.source}:${movie.id}`} movie={movie} onToggleWatched={handleToggleWatched} />
            ))}
          </div>

          <div ref={sentinelRef} className="library__sentinel" data-testid="scroll-sentinel" />
          {isLoadingMore && (
            <p className="status-line library__next" role="status">
              <span className="dot dot--busy" aria-hidden="true" />
              {t("home.loading-more")}
            </p>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
