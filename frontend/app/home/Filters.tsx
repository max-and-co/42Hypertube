"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "../i18n/LanguageContext";
import Dropdown from "../components/Dropdown";

export type Filters = {
  query: string;
  source: string;
  sortBy: string;
  sortDir: string;
  genre: string;
  yearMin: string;
  yearMax: string;
  imdbMin: string;
};

export const DEFAULT_FILTERS: Filters = {
  query: "",
  source: "all",
  sortBy: "downloads",
  sortDir: "desc",
  genre: "",
  yearMin: "",
  yearMax: "",
  imdbMin: "",
};

// Values are matched against archive.org subjects and PeerTube categories.
const GENRES = [
  "comedy", "drama", "horror", "western", "crime", "film noir", "sci-fi", "adventure",
  "romance", "mystery", "thriller", "war", "animation", "documentary", "musical",
];

type Props = {
  /** What the controls show. */
  draft: Filters;
  /** What was last searched: the pills describe this. */
  applied: Filters;
  error: string | null;
  onType: (field: keyof Filters, value: string) => void;
  /** A choice in a list applies at once. */
  onChoose: (field: keyof Filters, value: string) => void;
  /** Search with the draft. False when it is invalid. */
  onApply: () => boolean;
  onReset: () => void;
  /** Forget typed values that were never applied. */
  onDiscard: () => void;
};

// A row of pills under the heading. The order is one split pill (the field,
// then its direction); genre and source are lists; years and grade share a
// small form. A pill that filters something is filled.
export default function FilterPills({ draft, applied, error, onType, onChoose, onApply, onReset, onDiscard }: Props) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rangeRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const id = useId();

  const close = (discard: boolean) => {
    if (!open) return;
    setOpen(false);
    toggleRef.current?.focus();
    if (discard) onDiscard();
  };

  useEffect(() => {
    if (!open) return;
    firstRef.current?.focus({ preventScroll: true });
    const away = (e: MouseEvent) => {
      if (rangeRef.current?.contains(e.target as Node)) return;
      setOpen(false);
      onDiscard();
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
    // Only when the form opens or closes: onDiscard is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (onApply()) close(false);
  };

  const sources = [
    { value: "all", label: t("home.source-all") },
    { value: "archive", label: "Archive.org" },
    { value: "peertube", label: "PeerTube" },
  ];

  const years = applied.yearMin && applied.yearMax
    ? applied.yearMin === applied.yearMax ? applied.yearMin : `${applied.yearMin}–${applied.yearMax}`
    : applied.yearMin ? t("home.year-since").replace("{year}", applied.yearMin)
    : applied.yearMax ? t("home.year-until").replace("{year}", applied.yearMax)
    : null;
  const grade = applied.imdbMin ? t("home.rated").replace("{grade}", applied.imdbMin) : null;
  const range = [years, grade].filter(Boolean).join(" · ");
  const anySet = Boolean(applied.genre || applied.source !== "all" || range);
  const type = (field: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement>) => onType(field, e.target.value);

  return (
    <form className="pills" onSubmit={submit} aria-label={t("home.filters")} noValidate>
      <div className="pill-split">
        <Dropdown
          prefix={t("home.sort")}
          testId="sort-by"
          value={draft.sortBy}
          onChange={(value) => onChoose("sortBy", value)}
          display={t(`home.order.${draft.sortBy}.${draft.sortDir}`)}
          options={[
            { value: "downloads", label: t("home.sort-popularity") },
            { value: "title", label: t("home.sort-name") },
            { value: "imdb_rating", label: t("home.sort-imdb") },
            { value: "year", label: t("home.sort-year") },
          ]}
        />
        <Dropdown
          className="pill-split__dir"
          prefix={t("home.direction")}
          testId="sort-dir"
          align="right"
          value={draft.sortDir}
          onChange={(value) => onChoose("sortDir", value)}
          display={
            <svg width="11" height="13" viewBox="0 0 11 13" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d={draft.sortDir === "asc" ? "M5.5 12V1.5M1.5 5.5l4-4 4 4" : "M5.5 1v10.5M1.5 7.5l4 4 4-4"} />
            </svg>
          }
          options={[
            { value: "desc", label: t("home.desc"), text: t(`home.order.${draft.sortBy}.desc`) },
            { value: "asc", label: t("home.asc"), text: t(`home.order.${draft.sortBy}.asc`) },
          ]}
        />
      </div>

      <span className="pills__gap" aria-hidden="true" />

      <Dropdown
        className={applied.genre ? "is-set" : ""}
        prefix={t("home.genre")}
        testId="genre-filter"
        value={draft.genre}
        onChange={(value) => onChoose("genre", value)}
        display={draft.genre ? undefined : t("home.genre")}
        options={[
          { value: "", label: t("home.genre-all") },
          ...GENRES.map((genre) => ({ value: genre, label: t(`genre.${genre}`) })),
        ]}
      />
      <Dropdown
        className={applied.source !== "all" ? "is-set" : ""}
        prefix={t("home.source")}
        testId="source-filter"
        value={draft.source}
        onChange={(value) => onChoose("source", value)}
        display={draft.source === "all" ? t("home.source") : undefined}
        options={sources}
      />

      <div ref={rangeRef} className="range" onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.preventDefault();
        close(true);
      }}>
        <button
          ref={toggleRef}
          type="button"
          className={`pill${range ? " is-set" : ""}`}
          data-testid="filters-toggle"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={`${id}-range`}
          onClick={() => (open ? close(true) : setOpen(true))}
        >
          {range || t("home.year-rating")}
          <svg className="pill__chevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        {open && <div className="range__scrim" onClick={() => close(true)} />}
        <div
          id={`${id}-range`}
          className="range__pop glass"
          data-open={open}
          role="dialog"
          aria-label={t("home.year-rating")}
        >
          <div className="range__head">
            <h2>{t("home.year-rating")}</h2>
            <button type="button" className="text-link" onClick={() => close(true)}>{t("home.close")}</button>
          </div>
          <div className="range__fields">
            <div className="field">
              <label htmlFor={`${id}-from`}>{t("home.year-min")}</label>
              <input ref={firstRef} id={`${id}-from`} className="input" data-testid="year-min" value={draft.yearMin} onChange={type("yearMin")} inputMode="numeric" maxLength={4} placeholder={t("home.any")} autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor={`${id}-to`}>{t("home.year-max")}</label>
              <input id={`${id}-to`} className="input" data-testid="year-max" value={draft.yearMax} onChange={type("yearMax")} inputMode="numeric" maxLength={4} placeholder={t("home.any")} autoComplete="off" />
            </div>
            <div className="field range__wide">
              <label htmlFor={`${id}-imdb`}>{t("home.imdb-min")}</label>
              <input id={`${id}-imdb`} className="input" data-testid="imdb-min" value={draft.imdbMin} onChange={type("imdbMin")} inputMode="decimal" maxLength={4} placeholder={t("home.any")} autoComplete="off" />
            </div>
          </div>
          {error && <p className="notice" role="alert" data-testid="filter-error">{error}</p>}
          <div className="range__actions">
            <button className="btn btn--quiet btn--small" type="button" onClick={onReset} data-testid="reset-filters">{t("home.reset-filters")}</button>
            <button className="btn btn--small" type="submit" data-testid="apply-filters">{t("home.apply")}</button>
          </div>
        </div>
      </div>

      {anySet && (
        <button type="button" className="pills__clear" onClick={onReset}>
          {t("home.reset-filters")}
        </button>
      )}
    </form>
  );
}
