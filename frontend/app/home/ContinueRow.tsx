"use client";

import { useEffect, useState } from "react";
import Link from "../components/Link";
import Plate from "../components/Plate";
import { useLanguage } from "../i18n/LanguageContext";
import { posterUrl } from "../lib/api";

export type ContinueItem = {
  id: string;
  source: string;
  title: string;
  year: number | null;
  thumbnail: string | null;
  position: number;
  duration: number;
};

function timeLeft(item: ContinueItem, t: (key: string) => string): string {
  const minutes = Math.max(1, Math.round((item.duration - item.position) / 60));
  const span = minutes >= 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
  return t("home.time-left").replace("{time}", span);
}

// The viewer's unfinished films, last watched first: one click takes them
// back to where they stopped (the film page reads the place itself).
export default function ContinueRow() {
  const { t } = useLanguage();
  const [items, setItems] = useState<ContinueItem[]>([]);

  useEffect(() => {
    let live = true;
    fetch("/api/movies/continue")
      .then((response) => (response.ok ? response.json() : []))
      .then((data: unknown) => {
        if (live && Array.isArray(data)) setItems(data as ContinueItem[]);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const remove = (item: ContinueItem) => {
    const key = `${item.source}:${item.id}`;
    const before = items;
    setItems((list) => list.filter((other) => `${other.source}:${other.id}` !== key));
    fetch(`/api/movies/${encodeURIComponent(item.id)}/progress?source=${encodeURIComponent(item.source)}`, { method: "DELETE" })
      .then((response) => {
        if (!response.ok) throw new Error();
      })
      .catch(() => setItems(before));
  };

  if (items.length === 0) return null;

  return (
    <section className="continue" aria-labelledby="continue-title" data-testid="continue-row">
      <h2 id="continue-title" className="continue__title">{t("home.continue")}</h2>
      <ul className="continue__list">
        {items.map((item) => {
          const share = Math.min(Math.max(item.position / item.duration, 0), 1);
          return (
            <li key={`${item.source}:${item.id}`} className="continue__item" data-testid="continue-card" data-movie-key={`${item.source}:${item.id}`}>
              <div className="continue__plate">
                <Plate name={item.title} src={posterUrl(item.thumbnail)} mark={item.year} />
                <span className="continue__bar" role="progressbar" aria-label={t("home.progress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
                  <span style={{ width: `${share * 100}%` }} />
                </span>
              </div>
              <h3 className="continue__name">
                <Link href={`/watch/${encodeURIComponent(item.source)}/${encodeURIComponent(item.id)}`}>
                  <span data-testid="continue-title">{item.title}</span>
                </Link>
              </h3>
              <p className="continue__left" data-testid="continue-left">{timeLeft(item, t)}</p>
              <button
                type="button"
                className="continue__remove glass"
                onClick={() => remove(item)}
                aria-label={t("home.continue-remove").replace("{title}", item.title)}
                data-testid="continue-remove"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
