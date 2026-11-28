"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Dropdown from "../../../components/Dropdown";
import { useLanguage } from "../../../i18n/LanguageContext";

export type SubtitleTrack = { language: string; label: string; url: string };

type Props = {
  src: string;
  /** The film's length in seconds when the video cannot know it yet: a film
   * converted, or a fragmented mp4 read front to back, while it downloads
   * only reports what has arrived so far. */
  knownDuration?: number;
  tracks: SubtitleTrack[];
  /** The one track shown by default: the first in the viewer's language. */
  defaultTrackUrl?: string;
  /** Receives the <video> so the page can release it when it is left. */
  videoRef: (element: HTMLVideoElement | null) => void;
};

function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const s = Math.floor(seconds % 60);
  const m = Math.floor((seconds / 60) % 60);
  const h = Math.floor(seconds / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// The <video> with our own controls on a glass bar, in place of the browser's.
// Subtitles are still the browser's own text tracks: the menu only switches
// their mode, so what it shows is always what the film is showing.
export default function Player({ src, knownDuration, tracks, defaultTrackUrl, videoRef }: Props) {
  const { t } = useLanguage();
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const idleTimer = useRef<number>();

  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [reported, setReported] = useState(0);
  const [muted, setMuted] = useState(false);
  const [idle, setIdle] = useState(false);
  const [showing, setShowing] = useState(-1);

  const attach = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    videoRef(element);
  }, [videoRef]);

  // The menu follows the tracks, whoever changed them (default, menu, browser).
  useEffect(() => {
    const list = video.current?.textTracks;
    if (!list) return;
    const read = () => setShowing(Array.from(list).findIndex((track) => track.mode === "showing"));
    read();
    list.addEventListener("change", read);
    list.addEventListener("addtrack", read);
    return () => {
      list.removeEventListener("change", read);
      list.removeEventListener("addtrack", read);
    };
  }, []);

  useEffect(() => () => window.clearTimeout(idleTimer.current), []);

  // Controls step aside while the film plays and nothing moves.
  const wake = () => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 2600);
  };

  const togglePlay = () => {
    const element = video.current;
    if (!element) return;
    // play() rejects when a pause or a page change interrupts it: not an error.
    if (element.paused) element.play().catch(() => undefined);
    else element.pause();
  };

  const toggleMute = () => {
    if (video.current) video.current.muted = !video.current.muted;
  };

  // While a film converts or streams front to back as it downloads, the bar
  // shows the whole film but only what has arrived can be reached: a later
  // point is clamped to its end. A length the video reports itself, close to
  // the known one, wins (the two can differ by a second or so).
  const tolerance = knownDuration ? Math.max(5, knownDuration * 0.02) : 0;
  const growing = knownDuration !== undefined && knownDuration > 0 && !(Number.isFinite(reported) && reported >= knownDuration - tolerance);
  const duration = growing ? knownDuration : reported;

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const element = video.current;
    if (!element) return;
    let target = Number(e.target.value);
    if (growing) {
      const ranges = element.buffered;
      const reachable = ranges.length ? ranges.end(ranges.length - 1) : 0;
      target = Math.min(target, Math.max(reachable - 1, 0));
    }
    element.currentTime = target;
    setTime(target);
  };

  const chooseSubtitles = (value: string) => {
    const list = video.current?.textTracks;
    if (!list) return;
    Array.from(list).forEach((track, index) => {
      track.mode = String(index) === value ? "showing" : "disabled";
    });
  };

  const toggleFullscreen = () => {
    const element = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else if (frame.current?.requestFullscreen) frame.current.requestFullscreen().catch(() => undefined);
    else element?.webkitEnterFullscreen?.(); // iPhone: only the video itself can go full screen
  };

  const seekable = Number.isFinite(duration) && duration > 0;

  return (
    <div
      ref={frame}
      className="player"
      data-idle={idle && playing ? "true" : "false"}
      onPointerMove={wake}
      onPointerDown={wake}
      onKeyDown={wake}
    >
      <video
        key={src}
        ref={attach}
        playsInline
        data-testid="video-player"
        onClick={togglePlay}
        onPlay={() => { setPlaying(true); wake(); }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onDurationChange={(e) => setReported(e.currentTarget.duration)}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
      >
        <source src={src} type="video/mp4" />
        {tracks.map((track) => (
          <track
            key={track.url}
            src={track.url}
            label={track.label}
            srcLang={track.language === "und" ? undefined : track.language}
            kind="subtitles"
            default={track.url === defaultTrackUrl}
          />
        ))}
      </video>

      {!playing && (
        <button type="button" className="player__start glass" onClick={togglePlay} aria-label={t("watch.play")}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
        </button>
      )}

      <div className="player__bar glass">
        <button type="button" className="player__key" onClick={togglePlay} aria-label={playing ? t("watch.pause") : t("watch.play")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {playing ? <path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z" /> : <path d="M7 4.5v15l13-7.5z" />}
          </svg>
        </button>

        <span className="player__time">
          {clock(time)}
          {seekable && <span> / {clock(duration)}</span>}
        </span>

        <input
          type="range"
          className="player__seek"
          min={0}
          max={seekable ? duration : 0}
          step="any"
          value={seekable ? Math.min(time, duration) : 0}
          onChange={seek}
          disabled={!seekable}
          aria-label={t("watch.seek")}
          style={{ "--played": seekable ? `${(Math.min(time, duration) / duration) * 100}%` : "0%" } as React.CSSProperties}
        />

        {tracks.length > 0 && (
          <Dropdown
            align="right"
            ariaLabel={t("watch.subtitles")}
            value={String(showing)}
            onChange={chooseSubtitles}
            options={[{ value: "-1", label: t("watch.subtitles-off") }, ...tracks.map((track, index) => ({ value: String(index), label: track.label }))]}
          />
        )}

        <button type="button" className="player__key" onClick={toggleMute} aria-label={muted ? t("watch.unmute") : t("watch.mute")} aria-pressed={muted}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
            {muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M16 9a4.5 4.5 0 0 1 0 6M18.8 6.5a8.5 8.5 0 0 1 0 11" />}
          </svg>
        </button>

        <button type="button" className="player__key" onClick={toggleFullscreen} aria-label={t("watch.fullscreen")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </svg>
        </button>
      </div>
    </div>
  );
}
