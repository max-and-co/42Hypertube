"use client";

import { useEffect, useRef, useState } from "react";
import Link from "../components/Link";
import Plate from "../components/Plate";
import { useLanguage } from "../i18n/LanguageContext";
import { posterUrl } from "../lib/api";

export type DiscoverMovie = {
  id: string;
  source: string;
  title: string;
  year: number | null;
  imdb_id?: string | null;
  imdb_rating: number | null;
  thumbnail: string | null;
  genres: string[];
  downloads: number | null;
  watched: boolean;
};

type Props = {
  movie: DiscoverMovie;
  onToggleWatched: (movie: DiscoverMovie) => void;
};

// One thumbnail: cover, name, year, grade, source, and whether it was watched.
// The whole card opens the film (the title link is stretched over it); only
// the watched switch sits above that.
export default function FilmCard({ movie, onToggleWatched }: Props) {
  const { t } = useLanguage();
  const ref = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);

  // In view = crossing the middle band of the screen, where the eye is.
  useEffect(() => {
    const card = ref.current;
    if (!card) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), {
      rootMargin: "-30% 0px -30% 0px",
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  return (
    <article
      ref={ref}
      className="film"
      data-in-view={inView ? "true" : "false"}
      data-testid="movie-card"
      data-movie-key={`${movie.source}:${movie.id}`}
      data-watched={movie.watched ? "true" : "false"}
    >
      <div className="film__plate">
        <Plate name={movie.title} src={posterUrl(movie.thumbnail)} mark={movie.year} lazy testId="movie-cover" />
        {movie.watched && (
          <span className="film__seen" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
      </div>

      <div className="film__body">
        <h3 className="film__title">
          <Link href={`/watch/${encodeURIComponent(movie.source)}/${encodeURIComponent(movie.id)}`}>
            <span data-testid="movie-title">{movie.title}</span>
          </Link>
        </h3>
        <p className="film__meta">
          <span data-testid="movie-year">{movie.year ?? "N/A"}</span>
          <span data-testid="movie-rating">IMDb {movie.imdb_rating !== null ? movie.imdb_rating.toFixed(1) : "N/A"}</span>
          <span>{movie.source === "peertube" ? "PeerTube" : "Archive.org"}</span>
        </p>
        <p className="film__foot">
          <button type="button" className="film__toggle" onClick={() => onToggleWatched(movie)} aria-pressed={movie.watched} data-testid="toggle-watched">
            <span className="film__toggle-dot" aria-hidden="true" />
            <span data-testid="watched-badge">{movie.watched ? t("home.watched") : t("home.unwatched")}</span>
          </button>
        </p>
      </div>
    </article>
  );
}
