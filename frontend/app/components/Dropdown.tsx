"use client";

import { useEffect, useId, useRef, useState } from "react";

// `label` is the option's accessible name. `text`, when given, is what is
// shown in its place (a friendlier wording of the same choice).
export type DropdownOption = { value: string; label: string; text?: string };

type Props = {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  labelledBy?: string;
  /** Names the control inside the button, before the value, so the value is read out too. */
  prefix?: string;
  /** Shown in the button in place of the selected option (which stays in it for screen readers). */
  display?: React.ReactNode;
  className?: string;
  align?: "left" | "right";
  testId?: string;
};

// A replacement for <select>: the native list is drawn by the OS and cannot
// be glass, or a bottom sheet on a phone. Keyboard: arrows, Home/End,
// Enter/Space to pick, Escape to close, first letter to jump.
export default function Dropdown({ value, options, onChange, ariaLabel, labelledBy, prefix, display, className = "", align = "left", testId }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  // Keys must reach the list even when a click did not focus the button
  // (Safari and Firefox on macOS never focus buttons on click).
  useEffect(() => {
    if (open) listRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const openList = () => {
    setActive(selectedIndex);
    setOpen(true);
  };

  const pick = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((i) => Math.min(options.length - 1, i + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        setActive(options.length - 1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        pick(active);
        break;
      case "Escape":
        // Close this list only, not a menu it sits in.
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        if (e.key.length === 1) {
          const letter = e.key.toLowerCase();
          const next = options.findIndex((o, i) => i > active && o.label.toLowerCase().startsWith(letter));
          const first = options.findIndex((o) => o.label.toLowerCase().startsWith(letter));
          if (next >= 0 || first >= 0) setActive(next >= 0 ? next : first);
        }
    }
  };

  return (
    <div ref={rootRef} className={`select ${className}`} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        className="select__button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        data-testid={testId}
        onClick={() => (open ? setOpen(false) : openList())}
      >
        {prefix && <span className="select__prefix">{prefix} </span>}
        {display ?? selected?.text ? (
          <>
            <span aria-hidden="true">{display ?? selected?.text}</span>
            <span className="sr-only">{selected?.label}</span>
          </>
        ) : (
          <span>{selected?.label}</span>
        )}
        <svg className="select__chevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <>
          {/* Phones only: the list is a sheet, and this dims the page behind it. */}
          <div className="select__scrim" onClick={() => setOpen(false)} />
          <div className={`select__pop glass${align === "right" ? " select__pop--right" : ""}`}>
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              className="select__list"
              aria-label={ariaLabel ?? prefix}
              aria-labelledby={labelledBy}
              aria-activedescendant={`${listId}-${active}`}
              tabIndex={-1}
            >
              {options.map((option, index) => (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  data-index={index}
                  role="option"
                  aria-selected={option.value === value}
                  aria-label={option.text ? option.label : undefined}
                  className={`select__option${index === active ? " is-active" : ""}`}
                  onMouseEnter={() => setActive(index)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(index)}
                >
                  <span className="dot" aria-hidden="true" />
                  {option.text ?? option.label}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
