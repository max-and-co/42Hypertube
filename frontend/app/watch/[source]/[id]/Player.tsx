"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Dropdown from "../../../components/Dropdown";
import { useLanguage } from "../../../i18n/LanguageContext";
import SeekPreview from "./SeekPreview";
import { clock, covers, lastEnd } from "./time";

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
  /** The film is still downloading or converting. */
  downloading?: boolean;
  /** Where the viewer stopped last time, in seconds: the film starts there. */
  startAt?: number;
  /** Where the viewer is: every few seconds of play, on pause, after a jump,
   * and on leaving (`leaving`: the page is closing, the request must outlive it). */
  onProgress?: (position: number, duration: number, leaving: boolean) => void;
};

// How often the place in the film is saved while it plays.
const PROGRESS_EVERY_MS = 10_000;

// A jump the browser cannot make where it is: reopen the film there.
type Resume = { at: number; play: boolean; subtitles: number; tries: number };

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

// The viewer's last speed, for the next film. Storage may be off (private window).
function savedSpeed(): number {
  try {
    const saved = Number(window.localStorage.getItem("player-speed"));
    return SPEEDS.includes(saved) ? saved : 1;
  } catch {
    return 1;
  }
}

// The <video> with our own controls on a glass bar, in place of the browser's.
// Subtitles are still the browser's own text tracks: the menu only switches
// their mode, so what it shows is always what the film is showing.
export default function Player({ src, knownDuration, tracks, defaultTrackUrl, videoRef, downloading = false, startAt, onProgress }: Props) {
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
  const [flash, setFlash] = useState<{ text: string; id: number } | null>(null);
  const flashTimer = useRef<number>();
  const [help, setHelp] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [resumed, setResumed] = useState<number | null>(null);
  const resumedTimer = useRef<number>();
  const [hover, setHover] = useState<{ at: number; x: number; width: number } | null>(null);

  // A film sent front to back as it downloads cannot be seeked: Chrome snaps
  // every jump to 0:00, even once it is all there. For a jump, the player
  // reopens it as a seekable file of what has arrived (?seekable), then goes
  // on to the next part when it reaches its end.
  const [reopen, setReopen] = useState(0);
  const resume = useRef<Resume | null>(null);
  const retryTimer = useRef<number>();
  const stillDownloading = useRef(downloading);
  stillDownloading.current = downloading;
  const source = reopen ? `${src}${src.includes("?") ? "&" : "?"}seekable=${reopen}` : src;

  const attach = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    videoRef(element);
    // Metadata that arrived before React listened: no durationchange to come.
    if (element && element.readyState >= 1) setReported(element.duration);
  }, [videoRef]);

  const reopenAt = useCallback((at: number, play: boolean, tries = 0) => {
    const list = video.current?.textTracks;
    const subtitles = list ? Array.from(list).findIndex((track) => track.mode === "showing") : -1;
    resume.current = { at, play, subtitles, tries };
    setTime(at);
    setReopen((n) => n + 1);
  }, []);

  // The new address is in <source>: load() makes the video read it.
  useEffect(() => {
    if (reopen) video.current?.load();
  }, [reopen]);

  useEffect(() => () => window.clearTimeout(retryTimer.current), []);

  // Another film or session: start from its own address again.
  useEffect(() => {
    resume.current = null;
    window.clearTimeout(retryTimer.current);
    setReopen(0);
  }, [src]);

  // load() puts the speed back to the default one: set both, on every load.
  const applySpeed = (element: HTMLVideoElement, rate: number) => {
    element.defaultPlaybackRate = rate;
    element.playbackRate = rate;
  };

  useEffect(() => {
    const rate = savedSpeed();
    setSpeed(rate);
    if (video.current) applySpeed(video.current, rate);
  }, []);

  const changeSpeed = (rate: number) => {
    if (video.current) applySpeed(video.current, rate);
    setSpeed(rate);
    try {
      window.localStorage.setItem("player-speed", String(rate));
    } catch {
      // Remembered for this film only.
    }
    say(`${rate}×`);
  };

  const stepSpeed = (direction: 1 | -1) => {
    const index = SPEEDS.indexOf(speed);
    const next = SPEEDS[Math.min(Math.max((index < 0 ? 2 : index) + direction, 0), SPEEDS.length - 1)];
    changeSpeed(next);
  };

  const resumeHere = (element: HTMLVideoElement) => {
    applySpeed(element, speed);
    const pending = resume.current;
    if (!pending) return;
    resume.current = null;
    const end = Math.max(lastEnd(element.seekable), element.duration || 0);
    element.currentTime = Math.min(pending.at, Math.max(end - 0.5, 0));
    if (pending.subtitles >= 0) {
      Array.from(element.textTracks).forEach((track, index) => {
        track.mode = index === pending.subtitles ? "showing" : "disabled";
      });
    }
    if (pending.play) element.play().catch(() => undefined);
    // Nothing new had arrived yet: look again in a moment.
    if (pending.at > end - 0.5 && stillDownloading.current && pending.tries < 40) {
      window.clearTimeout(retryTimer.current);
      retryTimer.current = window.setTimeout(() => reopenAt(pending.at, pending.play, pending.tries + 1), 3000);
    }
  };

  const reachedEnd = (element: HTMLVideoElement) => {
    // The end of what had arrived, not of the film: carry on from there.
    if (reopen && stillDownloading.current) reopenAt(element.currentTime, true);
  };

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

  useEffect(() => () => {
    window.clearTimeout(idleTimer.current);
    window.clearTimeout(flashTimer.current);
  }, []);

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
  // point lands at its end. A length the video reports itself, close to
  // the known one, wins (the two can differ by a second or so).
  const tolerance = knownDuration ? Math.max(5, knownDuration * 0.02) : 0;
  const growing = knownDuration !== undefined && knownDuration > 0 && !(Number.isFinite(reported) && reported >= knownDuration - tolerance);
  const duration = growing ? knownDuration : reported;

  // Every jump goes through here: the bar, the keys, the preview.
  const seekTo = (to: number) => {
    const element = video.current;
    if (!element) return;
    // Beyond what has arrived, the reopened film stops at its end (resumeHere).
    const end = Number.isFinite(duration) && duration > 0 ? duration : Math.max(lastEnd(element.seekable), 0);
    const target = Math.min(Math.max(to, 0), end);
    if (resume.current) {
      resume.current.at = target; // still reopening: only the destination changes
      setTime(target);
      return;
    }
    if (!covers(element.seekable, target)) {
      reopenAt(target, !element.paused);
      return;
    }
    element.currentTime = target;
    setTime(target);
  };

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => seekTo(Number(e.target.value));

  // What a key or a click just did, shown a moment in the middle of the film.
  const say = (text: string) => {
    window.clearTimeout(flashTimer.current);
    setFlash((last) => ({ text, id: (last?.id ?? 0) + 1 }));
    flashTimer.current = window.setTimeout(() => setFlash(null), 800);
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

  // The point of the film under the pointer on the bar, for the preview.
  const hoverBar = (e: React.PointerEvent<HTMLInputElement>) => {
    const box = frame.current?.getBoundingClientRect();
    if (!seekable || !box) return;
    const bar = e.currentTarget.getBoundingClientRect();
    const share = Math.min(Math.max((e.clientX - bar.left) / bar.width, 0), 1);
    setHover({ at: share * duration, x: e.clientX - box.left, width: box.width });
  };

  const leaveBar = () => setHover(null);

  // Where the film is, or is about to be once a reopen lands.
  const now = () => resume.current?.at ?? video.current?.currentTime ?? time;

  // ── Where the viewer is, for "Continue watching" ──
  // The last known place, kept in a ref: on leaving, the page may already have
  // released the <video> when this component's cleanup runs.
  const place = useRef<{ position: number; duration: number } | null>(null);
  const reportedAt = useRef(0);
  const played = useRef(false);
  const resumeDone = useRef(startAt === undefined);
  const progressHandler = useRef(onProgress);
  progressHandler.current = onProgress;

  const report = (leaving = false) => {
    const last = place.current;
    // Nothing to save before the film has played, or before it went back to
    // where it was (that would save 0:00 over the real place).
    if (!last || !played.current || !resumeDone.current) return;
    reportedAt.current = Date.now();
    progressHandler.current?.(last.position, last.duration, leaving);
  };

  if (seekable) place.current = { position: Math.min(now(), duration), duration };

  const reportSoon = () => {
    if (Date.now() - reportedAt.current >= PROGRESS_EVERY_MS) report();
  };

  const reportLatest = useRef(report);
  reportLatest.current = report;
  useEffect(() => {
    const leave = () => reportLatest.current(true);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave(); // left inside the app
    };
  }, []);

  // Back to where the viewer stopped, once the film can be jumped in.
  useEffect(() => {
    if (resumeDone.current || !seekable || startAt === undefined) return;
    resumeDone.current = true;
    // Already playing from the start (the place came late): leave it be.
    if (played.current && now() > 5) return;
    seekTo(startAt);
    setResumed(startAt);
    window.clearTimeout(resumedTimer.current);
    resumedTimer.current = window.setTimeout(() => setResumed(null), 8000);
  });

  useEffect(() => () => window.clearTimeout(resumedTimer.current), []);

  const startOver = () => {
    seekTo(0);
    setResumed(null);
    played.current = true;
    place.current = { position: 0, duration };
    report();
  };

  const skip = (seconds: number) => {
    seekTo(now() + seconds);
    say(`${seconds > 0 ? "+" : "−"}${Math.abs(seconds)} s`);
  };

  const changeVolume = (step: number) => {
    const element = video.current;
    if (!element) return;
    element.volume = Math.round(Math.min(Math.max(element.volume + step, 0), 1) * 100) / 100;
    element.muted = element.volume === 0;
    say(t("watch.volume-level").replace("{level}", String(Math.round(element.volume * 100))));
  };

  // YouTube's keys, so they need no learning. Read on the whole page, but
  // never while the viewer types (the comment box) or works a menu.
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("textarea, select, [contenteditable=''], [contenteditable='true'], [role='listbox']")) return;
    if (target instanceof HTMLInputElement && target.type !== "range") return;
    // A focused button already answers Space and Enter itself.
    if (target?.closest("button") && (e.key === " " || e.key === "Enter")) return;

    if (help && e.key === "Escape") {
      setHelp(false);
      e.preventDefault();
      return;
    }
    const element = video.current;
    if (!element) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    switch (key) {
      case " ":
      case "k":
        togglePlay();
        break;
      case "ArrowLeft":
        skip(-5);
        break;
      case "ArrowRight":
        skip(5);
        break;
      case "ArrowUp":
        changeVolume(0.1);
        break;
      case "ArrowDown":
        changeVolume(-0.1);
        break;
      case "m":
        toggleMute();
        say(element.muted ? t("watch.sound-off") : t("watch.sound-on"));
        break;
      case "f":
        toggleFullscreen();
        break;
      case "<":
        stepSpeed(-1);
        break;
      case ">":
        stepSpeed(1);
        break;
      case "?":
        setHelp((open) => !open);
        break;
      default:
        if (/^[0-9]$/.test(key) && seekable) {
          seekTo((duration * Number(key)) / 10);
          say(clock((duration * Number(key)) / 10));
          break;
        }
        return;
    }
    e.preventDefault(); // no page scroll on Space or the arrows
    wake();
  };

  const keyHandler = useRef(onKey);
  keyHandler.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  const shortcuts: [string[], string][] = [
    [["Space", "K"], t("watch.key-play")],
    [["←", "→"], t("watch.key-seek-5")],
    [["↑", "↓"], t("watch.key-volume")],
    [["M"], t("watch.key-mute")],
    [["F"], t("watch.key-fullscreen")],
    [["<", ">"], t("watch.key-speed")],
    [["0–9"], t("watch.key-jump")],
    [["?"], t("watch.key-help")],
  ];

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
        onPlay={() => { setPlaying(true); played.current = true; wake(); }}
        onPause={() => { setPlaying(false); report(); }}
        onSeeked={() => report()}
        onTimeUpdate={(e) => { if (!resume.current) setTime(e.currentTarget.currentTime); reportSoon(); }}
        onDurationChange={(e) => setReported(e.currentTarget.duration)}
        onLoadedMetadata={(e) => resumeHere(e.currentTarget)}
        onEnded={(e) => reachedEnd(e.currentTarget)}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
      >
        <source src={source} type="video/mp4" />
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

      <SeekPreview src={src} at={hover?.at ?? null} x={hover?.x ?? 0} frameWidth={hover?.width ?? 0} downloading={downloading} />

      {resumed !== null && (
        <div className="player__resumed glass" role="status" data-testid="player-resumed">
          <span>{t("watch.resumed-at").replace("{time}", clock(resumed))}</span>
          <button type="button" onClick={startOver} data-testid="player-start-over">{t("watch.start-over")}</button>
        </div>
      )}

      {flash && (
        <div key={flash.id} className="player__flash glass" role="status" data-testid="player-flash">{flash.text}</div>
      )}

      {help && (
        <div className="player__help glass" role="dialog" aria-label={t("watch.shortcuts")} data-testid="player-help">
          <div className="player__help-head">
            <p>{t("watch.shortcuts")}</p>
            <button type="button" className="player__key" onClick={() => setHelp(false)} aria-label={t("watch.shortcuts-close")}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
          <dl>
            {shortcuts.map(([keys, label]) => (
              <div key={label}>
                <dt>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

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
          data-testid="video-seek"
          min={0}
          max={seekable ? duration : 0}
          step="any"
          value={seekable ? Math.min(time, duration) : 0}
          onChange={seek}
          onPointerMove={hoverBar}
          onPointerDown={hoverBar}
          onPointerLeave={leaveBar}
          onPointerUp={(e) => { if (e.pointerType !== "mouse") leaveBar(); }}
          onPointerCancel={leaveBar}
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

        <Dropdown
          align="right"
          className="player__speed"
          ariaLabel={t("watch.speed")}
          testId="player-speed"
          value={String(speed)}
          onChange={(value) => changeSpeed(Number(value))}
          display={`${speed}×`}
          options={SPEEDS.map((rate) => ({ value: String(rate), label: `${rate}×`, text: rate === 1 ? t("watch.speed-normal") : undefined }))}
        />

        <button type="button" className="player__key" onClick={toggleMute} aria-label={muted ? t("watch.unmute") : t("watch.mute")} aria-pressed={muted}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
            {muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M16 9a4.5 4.5 0 0 1 0 6M18.8 6.5a8.5 8.5 0 0 1 0 11" />}
          </svg>
        </button>

        <button type="button" className="player__key player__help-key" onClick={() => setHelp((open) => !open)} aria-label={t("watch.shortcuts")} aria-expanded={help} data-testid="player-help-toggle">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="2.5" y="6" width="19" height="12" rx="2" />
            <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8" />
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
