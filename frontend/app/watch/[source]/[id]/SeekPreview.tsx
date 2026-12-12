"use client";

import { useEffect, useRef, useState } from "react";
import { clock, covers } from "./time";

type Props = {
  /** The player's own address for the film. */
  src: string;
  /** The point under the pointer on the bar, in seconds; null when off the bar. */
  at: number | null;
  /** Where to centre the preview, in pixels from the player's left edge. */
  x: number;
  /** The player's width, to keep the preview inside it. */
  frameWidth: number;
  /** The film is still downloading or converting: what can be shown grows. */
  downloading: boolean;
};

const WIDTH = 176;
// A preview of a film still downloading is opened again, at most this often,
// when the pointer reaches past what it could show.
const REFRESH_MS = 15_000;
// Opened with the page, a film still downloading may have nothing playable
// yet (the server answers 409): it is tried again after this long.
const RETRY_MS = 3_000;

// The picture at the point under the pointer, above the seek bar. A second,
// silent <video> of the same film is jumped to that point and its frame drawn
// on a canvas. It is opened as a seekable file (?seekable), the one form a
// film read front to back can jump in. Past what has arrived there is no
// picture yet: only the time is shown.
export default function SeekPreview({ src, at, x, frameWidth, downloading }: Props) {
  const preview = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wanted = useRef<number | null>(null);
  const openedAt = useRef(0);
  const [generation, setGeneration] = useState(0);
  const [height, setHeight] = useState(Math.round((WIDTH * 9) / 16));
  const [drawn, setDrawn] = useState<number | null>(null);
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The second video opens with the film, not on the first hover, so the
  // preview is ready the first time the pointer reaches the bar. Another
  // film: start over.
  useEffect(() => {
    openedAt.current = Date.now();
    setDrawn(null);
    setGeneration(0);
    return () => clearTimeout(retry.current);
  }, [src]);

  const onError = () => {
    if (!downloading) return;
    clearTimeout(retry.current);
    retry.current = setTimeout(() => {
      openedAt.current = Date.now();
      setGeneration((n) => n + 1);
    }, RETRY_MS);
  };

  const address = `${src}${src.includes("?") ? "&" : "?"}seekable=preview-${generation}`;

  const draw = () => {
    const element = preview.current;
    const context = canvas.current?.getContext("2d");
    if (!element || !context || element.readyState < 2) return;
    context.drawImage(element, 0, 0, context.canvas.width, context.canvas.height);
    setDrawn(element.currentTime);
  };

  // Jump the preview to the wanted point; a jump already under way finishes
  // first (seeked calls this again), so a fast pointer never piles them up.
  const follow = () => {
    const element = preview.current;
    const target = wanted.current;
    if (!element || target === null || element.readyState < 1 || element.seeking) return;
    if (!covers(element.seekable, target)) {
      if (downloading && Date.now() - openedAt.current > REFRESH_MS) {
        openedAt.current = Date.now();
        setGeneration((n) => n + 1);
      }
      return;
    }
    if (Math.abs(element.currentTime - target) < 0.5 && element.readyState >= 2) draw();
    else element.currentTime = target;
  };

  useEffect(() => {
    wanted.current = at;
    if (at !== null) follow();
  });

  const onMetadata = (element: HTMLVideoElement) => {
    if (element.videoWidth && element.videoHeight) {
      setHeight(Math.round((WIDTH * element.videoHeight) / element.videoWidth));
    }
    follow();
  };

  const onSeeked = () => {
    draw();
    const target = wanted.current;
    if (target !== null && Math.abs((preview.current?.currentTime ?? target) - target) >= 0.5) follow();
  };

  const showPicture = at !== null && drawn !== null && Math.abs(drawn - at) < Math.max(10, at * 0.02);
  const left = Math.min(Math.max(x, WIDTH / 2 + 8), Math.max(frameWidth - WIDTH / 2 - 8, WIDTH / 2 + 8));

  return (
    <>
      <video
        key={address}
        ref={preview}
        className="player__preview-source"
        src={address}
        muted
        playsInline
        preload="metadata"
        aria-hidden="true"
        tabIndex={-1}
        onLoadedMetadata={(e) => onMetadata(e.currentTarget)}
        onLoadedData={follow}
        onSeeked={onSeeked}
        onProgress={follow}
        onError={onError}
      />
      <div
        className="player__preview glass"
        data-testid="seek-preview"
        data-picture={showPicture ? "true" : "false"}
        hidden={at === null}
        style={{ left }}
        aria-hidden="true"
      >
        <canvas ref={canvas} width={WIDTH} height={height} hidden={!showPicture} data-testid="seek-preview-image" />
        <span>{clock(at ?? 0)}</span>
      </div>
    </>
  );
}
