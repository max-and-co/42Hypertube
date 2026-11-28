"use client";

import { useCallback, useState } from "react";

function initial(text: string): string {
  return (text.match(/[\p{L}\p{N}]/u)?.[0] ?? "·").toUpperCase();
}

type Props = {
  /** What the plate stands for: a film title or a member's name. */
  name: string;
  /** Same-origin image URL, if there is one. */
  src?: string;
  /** Small line in the corner when there is no picture (a year, usually). */
  mark?: string | number | null;
  round?: boolean;
  lazy?: boolean;
  className?: string;
  testId?: string;
};

// Covers come from public archives: small, badly cropped, often missing, and
// a blank pixel when the image proxy cannot fetch them. Every usable one gets
// the same greyscale treatment; without one the plate is plain graphite with
// the initial on it. A few pixels across is a placeholder, not a cover.
export default function Plate({ name, src, mark, round = false, lazy = false, className = "", testId }: Props) {
  const [state, setState] = useState<"loading" | "shown" | "empty">("loading");

  const inspect = useCallback((img: HTMLImageElement | null) => {
    // Also runs for an image that finished loading before React attached.
    if (img?.complete) setState(img.naturalWidth >= 8 && img.naturalHeight >= 8 ? "shown" : "empty");
  }, []);

  const classes = `plate${round ? " plate--round" : ""}${className ? ` ${className}` : ""}`;
  const type = (
    <>
      {!round && mark != null && mark !== "" && <span className="plate__mark" aria-hidden="true">{mark}</span>}
      <span className="plate__initial" aria-hidden="true">{initial(name)}</span>
    </>
  );

  if (!src) {
    return (
      <span className={classes} role="img" aria-label={name} data-testid={testId}>
        {type}
      </span>
    );
  }

  return (
    <span className={classes} data-state={state}>
      {type}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={src}
        ref={inspect}
        className="plate__img"
        src={src}
        alt={name}
        loading={lazy ? "lazy" : undefined}
        decoding="async"
        onLoad={(e) => inspect(e.currentTarget)}
        onError={() => setState("empty")}
        data-testid={testId}
      />
    </span>
  );
}
