# E2E selector contract

The Playwright suite (`tests/e2e/specs/`) finds elements **only** by ARIA role,
accessible name, label or `data-testid`, never by CSS class, Tailwind class
or DOM depth. A redesign may change any markup or style as long as everything
below still exists with the same meaning. Run `tests/run.sh` to check.

Texts the tests read are the **English** UI texts (default language), except
where noted.

## Landmarks and roles (every page)

| Selector | Must be |
|---|---|
| role `banner` | exactly one site header (`<header>` at page level) |
| role `main` | exactly one main section (`<main>`) |
| role `contentinfo` | exactly one site footer (`<footer>` at page level) |
| role `option`, name `Français` / `Name` / `Asc` / `Desc` / `Year` / `IMDb` / `Horror` / `All genres` | the options of an open dropdown (`role="listbox"` > `role="option"`), labelled with the English UI texts |
| roles `link` / `button` named like next / more / load / page N | must **not** exist in the library (no "next page" control, LIB-18) |
| `html[lang]` | the UI language code (`en`, `fr`, `es`) |

## Global

| data-testid | Points at | Notes |
|---|---|---|
| `logout-button` | the one-click logout button | on **every** page a signed-in visitor can open (library, film, settings, profiles, 404, forgot/reset password…). English text contains "Logout", French "Déconnexion". One click must end on `/login`, signed out. |
| `user-menu` | the library's account menu button | opens the menu holding `language-select` |
| `language-select` | the button of the language dropdown in that menu | options by role `option` (`English`, `Français`, `Español`); saved to the profile |
| `not-found` | the container of the not-found page | shown for any unknown address, signed in or not |

## Login, register, password reset

| data-testid | Points at |
|---|---|
| `login-identifier`, `login-password` | login inputs (username or e-mail, password) |
| `login-submit` | login submit button |
| `login-error` | login error message (only when there is one) |
| `oauth-42`, `oauth-github` | the "sign in with 42" / "with GitHub" links (start the OAuth flow) |
| `forgot-password-link` | link from login to `/forgot-password` |
| `register-first-name`, `register-last-name`, `register-username`, `register-email`, `register-password`, `register-confirm` | registration inputs |
| `register-language` | button of the preferred-language dropdown |
| `register-submit`, `register-error` | registration submit button, error message |
| `forgot-email`, `forgot-submit`, `forgot-success`, `forgot-error` | forgot-password input, button, success box, error |
| `reset-password`, `reset-confirm`, `reset-submit`, `reset-success`, `reset-error` | new password, confirmation, button, success box, error |

## Library (`/home`)

| data-testid | Points at | Notes |
|---|---|---|
| `search-input`, `search-submit` | search field, its submit button | |
| `movie-grid` | the thumbnail list | |
| `movie-card` | one thumbnail | attributes: `data-movie-key="<source>:<id>"` and `data-watched="true"|"false"` |
| `movie-title` | (in a card) the film name | exact title text |
| `movie-year` | (in a card) production year | exactly the year, or `N/A` |
| `movie-rating` | (in a card) IMDb grade | contains the grade with one decimal (`5.0`) or `N/A` |
| `movie-cover` | (in a card) the cover image | `<img>` with `alt` = title, `src` through `/api/movies/thumbnail?url=…`; a cardless fallback is `role="img"` |
| `watched-badge` | (in a card) the watched marker, inside `toggle-watched` | text "Watched" or "Unwatched" |
| `toggle-watched` | (in a card) the pill that shows and flips watched/unwatched | `aria-pressed` is true when watched |
| `scroll-sentinel` | element under the grid whose arrival in view loads the next page | |
| `no-results` | the "no results" message | |
| `sort-by`, `sort-dir`, `source-filter`, `genre-filter` | the pill buttons for sort field, direction, source and genre, always on the page | options picked by role `option`. A pill may show a friendlier wording for the choice (e.g. "A–Z" for `Name` + `Asc`). `sort-by` and `sort-dir` are the two halves of one split pill. |
| `filters-toggle` | the "Year and rating" pill | opens the small form (a popover on desktop, a bottom sheet on a phone) holding `year-min`, `year-max`, `imdb-min`, `apply-filters`, `reset-filters` and `filter-error` |
| `year-min`, `year-max`, `imdb-min` | filter inputs | in that form: open it first |
| `apply-filters`, `reset-filters` | filter buttons | in that form. A valid apply closes it; reset leaves it open. |
| `filter-error` | filter validation message | in that form; an invalid apply leaves it open |

## Film page (`/watch/:source/:id`)

| data-testid | Points at | Notes |
|---|---|---|
| `details-title` | film title (h1) | exact title |
| `details-year` | production year | exactly the year |
| `details-length` | length | contains "min" |
| `details-rating` | IMDb grade | contains `d.d` |
| `details-genres` | genres | |
| `details-summary` | summary | exact summary text |
| `details-director`, `details-producer`, `details-cast` | casting lines | contain the names |
| `details-cover` | cover image | |
| `details-subtitles` | list of subtitle languages | |
| `video-player` | the `<video>` element | appears once the stream is playable. Its `<track>` children (one per subtitle file) carry `srclang`, and **exactly one** has `default` when the viewer's language differs from the film's. |
| `video-seek` | the player's seek bar (`<input type="range">`, in seconds) | a jump the browser cannot make where it is (a film read front to back while it downloads) reopens the film there: it must land on the asked time, never 0:00. |
| `stream-status` | placeholder shown before the stream is playable | `data-status` = session status |
| `stream-progress` | download progress shown while playing and still downloading | `data-progress` = 0..1; absent once complete |
| `watch-error` | page-level error message | |
| `comment-input`, `comment-submit`, `comment-error` | comment textarea, post button (disabled when blank), error | |
| `comment-list` | the comment list | |
| `comment` | one comment | |
| `comment-author`, `comment-body` | (in a comment) author username (link to the profile), text shown as plain text | |

## Settings (`/settings`) and profiles (`/users/:id`, `/profile/:id`)

| data-testid | Points at |
|---|---|
| `settings-first-name`, `settings-last-name`, `settings-username`, `settings-email` | profile inputs |
| `settings-language` | preferred-language dropdown button |
| `settings-save`, `settings-success`, `settings-error` | save button, saved message, error message |
| `avatar-input` | the file input for the profile picture (may be visually hidden) |
| `avatar-image` | the current profile picture (`src` under `/api/users/avatars/`) |
| `avatar-error` | upload error message |
| `member-search` | member search input |
| `member-result` | one search result (clickable, opens the member's profile card) |
| `profile` | the profile card on `/users/:id` |
| `profile-username` | the member's username (contains it, e.g. `@name`) — also on the inline card in settings |
| `profile-fullname` | "First Last" |
| `profile-avatar` | the member's picture (`src` under `/api/users/avatars/`) |
| `profile-language` | the member's language |
| `profile-not-found` | message for an unknown member |

The member's e-mail must not appear anywhere in a profile page's HTML.
