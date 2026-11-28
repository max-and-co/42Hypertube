# Lumière: design note

## System

Graphite, one accent, one sans. Pages are flat and dark, ruled with hairlines, with generous spacing and large tight headings. Controls are **pills**: hairline capsules that fill when they are set, as in the library's filter row, which is the reference for everything else. Glass is kept for the chrome that floats over a page (header, menus, popovers, bottom sheets, player controls). There are no gradients, glows, textures or decorative colours.

## Palette

Tokens are custom properties in `app/globals.css`.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0b0b0c` | page |
| `--surface` | `#161618` | inputs, cards, cover plates, the glass tint |
| `--raised` | `#1e1e21` | a surface on a surface (avatar plate, hovered cover) |
| `--line` | `#2a2a2e` | hairlines, input borders |
| `--line-strong` | `#3a3a40` | pill outlines, hovered borders |
| `--text` | `#f2f2f3` | text, the fill of a set pill |
| `--muted` | `#8e8e95` | secondary text, placeholders (6.3:1 on `--bg`) |
| `--accent` | `#ff5a36` | **the only colour**, and only for state |
| `--tint`, `--tint-strong` | text at 6 % / 10 % | hover and active fills |

The accent marks: the selected option in a list, the focus ring, a watched film, the film count, the played part of a film and download progress, something busy (blinking dot), an error, and the one primary button of a form. Nothing is accent-coloured for decoration.

## Type

Geist, one variable file (`app/fonts/Geist-Variable.woff2`, SIL OFL) loaded with `next/font/local`: no font request leaves the origin. It is not preloaded, because a preloaded font that is not painted within a few seconds produces a console warning.

| Step | Size / line height | Weight, tracking | Used for |
|---|---|---|---|
| display | `clamp(2rem, 5vw, 3.25rem)` / 1.05 | 600, −0.04em | film title, member name, 404 |
| h1 | `clamp(1.875rem, 3.6vw, 2.625rem)` / 1.08 | 600, −0.035em | page titles |
| h2 | `1.375rem`–`1.5rem` / 1.2 | 600, −0.03em | comments, empty state |
| section | `1rem` / 1.3 | 600, −0.015em | settings sections |
| body | `0.9375rem` / 1.55 | 400 | everything else |
| small | `0.8125rem` / 1.45 | 400–500 | meta lines, hints, pills, labels |

Sentence case everywhere; nothing is upper-cased or letter-spaced. Numbers that line up (years, grades, times, counts) use tabular figures.

## Shapes

- Pills and buttons: `999px`. Inputs and notices: `10px`. Covers, cards, the player: `12`–`14px`. Popovers `14px`, the header `16px`, bottom sheets `20px`.
- **Buttons** are capsules. `.btn` is the accent-filled primary action; `.btn--quiet` is a hairline pill; `.btn--small` is 36 px high.
- **Inputs** sit on `--surface` with a hairline; focus is an accent border and a soft accent ring. Everything else gets a 2 px accent outline on keyboard focus.
- **Notices**: an error is tinted with the accent; a confirmation is a neutral surface with the accent dot.

## Glass

One class, `.glass`, on floating chrome only: the header, dropdown lists (bottom sheets under 640 px), the year-and-rating popover, the account menu, the player's control bar and start button.

- A 72 % graphite tint, `blur(20px) saturate(1.4)`, a one-pixel light inner border and one soft drop shadow.
- The blur is on `::before`, not on the element. A surface with `backdrop-filter` becomes the containing block of fixed children and cuts nested blurs off from the page, so a sheet or menu opened from a glass surface would be trapped in it.
- Fallbacks: solid `--surface` when `backdrop-filter` is unsupported and under `prefers-reduced-transparency: reduce`. Firefox gets a 92 % tint and a lighter blur: it reports `backdrop-filter` as supported even when it cannot draw it (software rendering), so the tint alone has to keep text legible.

## Filters

The library's sort and filters are a row of pills under the heading (`home/Filters.tsx`).

- **Sort** is one split pill: the field on the left ("Popular first", "A–Z", "Newest first"…), the direction arrow on the right, a hairline between.
- **Genre** and **Source** open a glass list and apply at once. **Year and rating** opens a small glass form with three typed fields, Apply and Reset; it stays open until the values are valid, and forgets what was typed but not applied.
- A pill that filters something is **filled** and shows its value ("Horror", "1920–1960 · Rated 7+"); a Reset link appears after the row.
- Under 640 px the row scrolls sideways and every list or form is a modal bottom sheet.
- Every trigger is a `<button>` with `aria-expanded` and `aria-haspopup`; Escape closes and gives focus back. An option keeps its plain name for assistive tech ("Asc", "Name") whatever wording it shows.

## Covers

`components/Plate.tsx` is the only way an image of a film or a member is shown.

- Every image gets the same treatment: a fixed crop (2:3 for films, a circle for members), greyscale with a slight contrast lift, a hairline. No tinting, and no difference between films.
- Without a usable image (missing, failed, or the blank pixel the image proxy answers for a dead link, anything under 8 px) the plate is plain graphite with the initial in the sans, and the year in the corner for a film.
- While an image loads the plate is empty, so nothing flashes.
- A watched film's cover is dimmed and carries an accent check; the card also says "Watched" in the accent.
