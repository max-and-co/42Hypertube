"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import "./watch.css";
import Link from "../../../components/Link";
import Plate from "../../../components/Plate";
import SiteHeader from "../../../components/SiteHeader";
import SiteFooter from "../../../components/SiteFooter";
import { useLanguage } from "../../../i18n/LanguageContext";
import { getSessionUser, posterUrl, type SessionUser } from "../../../lib/api";
import { localize } from "../../../lib/messages";
import { commentError, MAX_COMMENT_LENGTH } from "../../../lib/validation";
import { releaseMedia } from "../../../lib/media";
import Player, { type SubtitleTrack } from "./Player";

type MovieDetails = {
  id: number;
  title: string;
  year: number | null;
  imdb_rating: string | null;
  duration_minutes: number | null;
  genres: string[];
  thumbnail: string | null;
  cover_image: string | null;
  description: string | null;
  producer: string | null;
  director: string | null;
  main_cast: string[];
  comment_count: number;
};

type MovieComment = {
  id: number;
  content: string;
  author_id: number;
  author_username: string;
  movie_id: number;
  created_at: string;
};

type StreamSession = {
  session_id: string;
  status: string;
  mode: "direct" | "live" | null;
  progress: number;
  error: string | null;
  stream_url: string | null;
  /** Seconds, from the source or the converter: what the video cannot tell while it downloads. */
  duration: number | null;
  subtitle_tracks: SubtitleTrack[];
  default_subtitle_language: string | null;
};

const PLAYABLE = new Set(["ready", "complete"]);

export default function WatchPage() {
  const params = useParams<{ source: string; id: string }>();
  const router = useRouter();
  const { lang, t } = useLanguage();

  const source = useMemo(() => decodeURIComponent(params.source || ""), [params.source]);
  const externalId = useMemo(() => decodeURIComponent(params.id || ""), [params.id]);

  const [viewer, setViewer] = useState<SessionUser | null>(null);
  const [movieId, setMovieId] = useState<number | null>(null);
  const [movie, setMovie] = useState<MovieDetails | null>(null);
  const [comments, setComments] = useState<MovieComment[]>([]);
  const [session, setSession] = useState<StreamSession | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentError_, setCommentError] = useState<string | null>(null);
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const markedWatched = useRef(false);
  // Where the viewer stopped last time; read before the player opens.
  const [startAt, setStartAt] = useState<number | undefined>(undefined);
  // Last player element: kept after unmount (React clears refs before effect
  // cleanups run) so it can still be released.
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const keepVideo = useCallback((element: HTMLVideoElement | null) => {
    if (element) videoRef.current = element;
  }, []);

  // Leaving the page (in the app or for another site) never aborts a
  // half-loaded video: see lib/media.ts.
  useEffect(() => {
    const player = () => videoRef.current;
    const release = () => releaseMedia(player());
    window.addEventListener("pagehide", release);
    return () => {
      window.removeEventListener("pagehide", release);
      release();
    };
  }, []);

  const fetchComments = useCallback(async (targetMovieId: number) => {
    const response = await fetch(`/api/movies/${targetMovieId}/comments?page=1&limit=50`);
    if (!response.ok) throw new Error(t("watch.load-failed"));
    const payload = (await response.json()) as MovieComment[];
    setComments(Array.isArray(payload) ? payload : []);
  }, [t]);

  const startSession = useCallback(async () => {
    const response = await fetch("/api/torrent/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source, external_id: externalId }),
    });
    if (!response.ok) throw new Error(t("watch.stream-failed"));
    setSession((await response.json()) as StreamSession);
  }, [externalId, source, t]);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await getSessionUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      setViewer(user);

      // Only the film's identity is sent: its details are read by the server.
      const ingestResponse = await fetch("/api/movies/external/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, external_id: externalId }),
      });
      const ingest = (await ingestResponse.json().catch(() => ({}))) as { ok?: boolean; movie_id?: number };
      if (!ingestResponse.ok || ingest.ok === false || !ingest.movie_id) throw new Error(t("watch.not-found"));
      const movie_id = ingest.movie_id;
      setMovieId(movie_id);

      const movieResponse = await fetch(`/api/movies/${movie_id}`);
      if (!movieResponse.ok) throw new Error(t("watch.load-failed"));
      setMovie((await movieResponse.json()) as MovieDetails);
      await fetchComments(movie_id);
      const progressResponse = await fetch(`/api/movies/${encodeURIComponent(externalId)}/progress?source=${encodeURIComponent(source)}`);
      const progress = progressResponse.ok ? ((await progressResponse.json()) as { position: number | null }) : null;
      setStartAt(progress?.position ?? undefined);
      await startSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("error.generic"));
    } finally {
      setLoading(false);
    }
  }, [externalId, fetchComments, router, source, startSession, t]);

  useEffect(() => {
    if (!/^(archive|peertube)$/.test(source) || !externalId) {
      setError(t("watch.invalid-url"));
      setLoading(false);
      return;
    }
    bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, externalId]);

  // Poll until the download is complete (not just playable): subtitles found
  // later in the download are then added to the player too.
  useEffect(() => {
    if (!session?.session_id) return;
    if (session.status === "complete" || session.status === "error") return;
    const delay = PLAYABLE.has(session.status) ? 5000 : 1500;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/torrent/sessions/${session.session_id}`);
        if (response.ok) setSession((await response.json()) as StreamSession);
      } catch {
        // Next render retries.
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [session]);

  useEffect(() => {
    if (!session || !PLAYABLE.has(session.status) || markedWatched.current) return;
    markedWatched.current = true;
    fetch(`/api/movies/${encodeURIComponent(externalId)}/watched-toggle?source=${encodeURIComponent(source)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ watched: true }),
    }).catch(() => undefined);
  }, [externalId, session, source]);

  // keepalive: the last save is sent as the page closes, and must outlive it.
  const saveProgress = useCallback((position: number, duration: number, leaving: boolean) => {
    fetch(`/api/movies/${encodeURIComponent(externalId)}/progress?source=${encodeURIComponent(source)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ position, duration }),
      keepalive: leaving,
    }).catch(() => undefined);
  }, [externalId, source]);

  const streamSrc = session && PLAYABLE.has(session.status) ? `/api/stream/${session.session_id}` : null;
  // Only one track may be the default: the first one in the viewer's language.
  const defaultTrackUrl = session?.subtitle_tracks.find((track) => track.language === session.default_subtitle_language)?.url;

  const handleRetry = async () => {
    setError(null);
    try {
      await startSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("error.generic"));
    }
  };

  const handleSubmitComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!movieId) return;
    const invalid = commentError(commentDraft);
    setCommentError(invalid);
    if (invalid) return;

    setCommentSubmitting(true);
    try {
      const response = await fetch(`/api/movies/${movieId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment: commentDraft.trim() }),
      });
      if (!response.ok) throw new Error(t("watch.failed-comment"));
      setCommentDraft("");
      await fetchComments(movieId);
    } catch (err) {
      setCommentError(err instanceof Error ? err.message : t("watch.failed-comment"));
    } finally {
      setCommentSubmitting(false);
    }
  };

  const cover = movie ? posterUrl(movie.cover_image || movie.thumbnail) : undefined;
  const percent = Math.round((session?.progress ?? 0) * 100);
  const tracks = session?.subtitle_tracks || [];

  return (
    <div className="shell watch">
      {/* Signed-out visitors are sent to sign in before anything shows. */}
      <SiteHeader viewer={viewer ?? true} />

      <main>
        <Link href="/home" className="watch__back">{t("watch.back")}</Link>

        {loading && (
          <p className="status-line mt-10" role="status">
            <span className="dot dot--busy" aria-hidden="true" />
            {t("watch.preparing")}
          </p>
        )}
        {error && <p className="notice mt-6" role="alert" data-testid="watch-error">{error}</p>}

        {!loading && movie && (
          <>
            <section className="watch__stage" aria-label={t("watch.player")}>
              {streamSrc ? (
                <Player src={streamSrc} knownDuration={session?.duration ?? undefined} tracks={tracks} defaultTrackUrl={defaultTrackUrl} videoRef={keepVideo} downloading={session?.status !== "complete"} startAt={startAt} onProgress={saveProgress} />
              ) : (
                <div className="watch__wait" data-testid="stream-status" data-status={session?.status ?? "queued"}>
                  {session?.status === "error" ? (
                    <>
                      <p className="watch__wait-title">{t("watch.status-error")}</p>
                      <p className="watch__wait-note">{session.error || t("watch.stream-failed")}</p>
                      <button className="btn btn--quiet btn--small mt-2" type="button" onClick={handleRetry}>{t("watch.retry")}</button>
                    </>
                  ) : (
                    <>
                      <p className="watch__wait-state">
                        <span className="dot dot--busy" aria-hidden="true" />
                        {percent > 0 ? `${percent}%` : t("watch.stream-status")}
                      </p>
                      <p className="watch__wait-title">{t(`watch.status-${session?.status ?? "queued"}`)}</p>
                      <p className="watch__wait-note">{t("watch.wait-note")}</p>
                      <span className="watch__meter" style={{ "--done": `${percent}%` } as React.CSSProperties} />
                    </>
                  )}
                </div>
              )}
              {streamSrc && session?.status !== "complete" && (
                <p className="watch__progress" data-testid="stream-progress" data-progress={session?.progress ?? 0}>
                  <span className="watch__meter" style={{ "--done": `${percent}%` } as React.CSSProperties} />
                  <span>
                    {t("watch.progress")} {percent}%. {session?.mode === "live" ? t("watch.live-note") : t("watch.progress-note")}
                  </span>
                </p>
              )}
            </section>

            <section className="watch__details">
              <div className="watch__text">
                <h1 data-testid="details-title">{movie.title}</h1>
                <p className="watch__facts">
                  <span data-testid="details-year">{movie.year || "N/A"}</span>
                  <span data-testid="details-length">{movie.duration_minutes ? `${movie.duration_minutes} min` : t("watch.duration-unknown")}</span>
                  <span data-testid="details-rating">IMDb {movie.imdb_rating || "N/A"}</span>
                </p>
                <ul className="watch__genres" data-testid="details-genres">
                  {(movie.genres?.length ? movie.genres : [t("watch.genre-unknown")]).map((genre) => (
                    <li key={genre}>{genre}</li>
                  ))}
                </ul>
                {movie.description ? <p className="watch__summary" data-testid="details-summary">{movie.description}</p> : null}

                <dl className="watch__credits">
                  <div>
                    <dt>{t("watch.director")}</dt>
                    <dd data-testid="details-director">{movie.director || t("watch.unknown")}</dd>
                  </div>
                  <div>
                    <dt>{t("watch.producer")}</dt>
                    <dd data-testid="details-producer">{movie.producer || t("watch.unknown")}</dd>
                  </div>
                  <div>
                    <dt>{t("watch.cast")}</dt>
                    <dd data-testid="details-cast">{(movie.main_cast || []).join(", ") || t("watch.unknown")}</dd>
                  </div>
                  <div>
                    <dt>{t("watch.subtitles")}</dt>
                    <dd data-testid="details-subtitles">{Array.from(new Set(tracks.map((track) => track.label))).join(", ") || t("watch.none-detected")}</dd>
                  </div>
                </dl>
              </div>

              <div className="watch__cover">
                <Plate name={movie.title} src={cover} mark={movie.year} testId="details-cover" />
              </div>
            </section>

            <section className="watch__comments">
              <h2>{t("watch.comments")}</h2>
              <form onSubmit={handleSubmitComment} noValidate>
                <textarea
                  className="input"
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder={t("watch.comment-placeholder")}
                  maxLength={MAX_COMMENT_LENGTH}
                  aria-label={t("watch.comment-placeholder")}
                  data-testid="comment-input"
                  rows={3}
                />
                {commentError_ && <p className="notice" role="alert" data-testid="comment-error">{localize(commentError_, t)}</p>}
                <div className="watch__comment-send">
                  <span className="hint">{commentDraft.trim().length} / {MAX_COMMENT_LENGTH}</span>
                  <button type="submit" className="btn btn--small" disabled={commentSubmitting || !commentDraft.trim()} data-testid="comment-submit">
                    {commentSubmitting ? t("watch.posting") : t("watch.post")}
                  </button>
                </div>
              </form>

              <div className="watch__comment-list" data-testid="comment-list">
                {comments.length === 0 ? <p className="watch__quiet">{t("watch.no-comments")}</p> : null}
                {comments.map((comment) => (
                  <article key={comment.id} data-testid="comment">
                    <p className="watch__byline">
                      <Link href={`/users/${comment.author_id}`} className="text-link" data-testid="comment-author">{comment.author_username}</Link>
                      <time dateTime={comment.created_at}>
                        {new Date(comment.created_at).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" })}
                      </time>
                    </p>
                    <p className="watch__comment-body" data-testid="comment-body">{comment.content}</p>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
