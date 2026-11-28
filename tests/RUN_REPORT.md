# Subject v7.1 QA — run report

Entry point: `tests/run.sh`. It builds and starts a fresh `hypertube-qa` stack on port 18080, runs the backend suite, then the e2e suite in 4 browser projects, then checks the server logs, prints the per-requirement summary and removes the stack. The matrix is `tests/SUBJECT_MATRIX.md` and the selector contract is `tests/e2e/SELECTORS.md`.

## Last two full runs (consecutive, both green)

Both runs printed the same summary:

```
190 passed, 1 deselected            (backend pytest; the deselected one is the log check, run in phase 3)
88 passed                           (Playwright)
1 passed                            (server logs: no Traceback / ERROR / WARNING)
backend:pytest             passed  191  failed   0  skipped   0
e2e:chromium-desktop       passed   22  failed   0  skipped   0
e2e:chromium-mobile        passed   22  failed   0  skipped   0
e2e:firefox-desktop        passed   22  failed   0  skipped   0
e2e:firefox-mobile         passed   22  failed   0  skipped   0
Requirements: 133/133 PASS — tests run: 279 — GREEN
backend exit=0  e2e exit=0  logs exit=0  report exit=0
RESULT: GREEN
```

The pytest count is 191 because the logs test is counted with the backend suite. One full run takes about 6 minutes.

The flake check took four attempts before two greens came in a row. Every red run in between pointed to a real defect or a test race, and each was fixed. Those fixes are bugs 13–18 below and the timing notes in the matrix.

## App bugs found and fixed

| # | Req | Root cause | Fix (file:line) |
|---|---|---|---|
| 1 | API-14, UI-23 | `GET /users/:id` returned the e-mail to any authenticated user. | `_api_user()` adds the e-mail only for the owner. Used by GET and PATCH: `user-service/routers/users.py:257` |
| 2 | API-4, API-16 | `PATCH /users/:id` let anyone change another member's username and picture. Only e-mail and password were owner-only. | Any change to another profile now returns 403: `user-service/routers/users.py:297` |
| 3 | API-18 | `GET /movies/:id` had no `length` field (only `duration_minutes`). | Added `length` (minutes): `user-service/routers/movies.py:695` |
| 4 | API-23, API-24, API-25 | A `201 Created` comment came back with no `Location` header. | `comment_location()` sets it on both create routes: `user-service/routers/comments.py:12`, `user-service/routers/movies.py:880`. `POST /comments` now also returns `author_username`. |
| 5 | LIB-1, VID-1, API-3 | Auth ran inside the handler, after FastAPI validated the body and query. An anonymous request with a bad payload got 422 instead of 401 (sessions, PATCH users, comments, avatar, discover…). | Auth moved to `Depends(...)`, which runs before validation: `user-service/routers/{users,comments,movies}.py` (e.g. `movies.py:466`), `torrent-service/main.py:118` |
| 6 | VID-19 | A stream session is shared per film. The default subtitle language and the external subtitle lookup were set once, from whoever opened the film first. A later viewer with another preferred language got no subtitles in that language (OpenSubtitles) and the wrong default. | The default language is computed per viewer in `public_view()`, and a reused session fetches the new viewer's language: `torrent-service/services/session_service.py:818`, `:878` |
| 7 | VID-18, VID-19 | Subtitle files that finished in the download's last poll were never published. | Remaining subtitle files are published after the loop: `session_service.py:760` |
| 8 | VID-19 | Two tracks in the viewer's language (torrent file + OpenSubtitles) were both marked `default`, which is invalid. | Only the first matching track is default: `frontend/app/watch/[source]/[id]/page.tsx:187` |
| 9 | UI-14 | Forgot and reset password pages had no logout for a signed-in visitor (header assumed signed out). | `SiteHeader` asks the session when the page does not say: `frontend/app/components/SiteHeader.tsx:15` |
| 10 | ELIM-1 (Chromium) | Unknown URL → HTTP 404 document. Chrome logs "Failed to load resource … 404". | Catch-all route renders the not-found page with status 200 and `noindex`. The API keeps real 404s. `frontend/app/[...missing]/page.tsx` |
| 11 | ELIM-1 (Firefox) | Next prefetches links in view. When the visitor leaves first, the aborted prefetch logs "Failed to fetch RSC payload" plus a script-load warning. | Shared `Link` with `prefetch={false}`: `frontend/app/components/Link.tsx`, used by every page |
| 12 | ELIM-1 (Chromium) | Logout deleted the cookie while the page was still running (video, subtitle tracks, a pending profile fetch), which produced 401s in the console. | `signOut()` sets a per-tab flag, does a full page load of `/login`, and the login page ends the session. sessionStorage, so another site cannot log a user out. `frontend/app/lib/api.ts:72` |
| 13 | UI-14 (Firefox) | Login and register showed a logout button while redirecting a signed-in visitor. Next's history update then cancelled the logout navigation. | Their header never offers logout. The library's does, after the redirect. `frontend/app/login/page.tsx:51`, `register/page.tsx` |
| 14 | ELIM-1 (Firefox) | Profile page and member search fetches had no `catch`. A fetch aborted by leaving the page became an uncaught page error. | Added `catch`: `frontend/app/users/[id]/page.tsx:47`, `frontend/app/settings/page.tsx:147` (and the profile-card fetch) |
| 15 | ELIM-1 (Firefox) | Leaving the watch page while the video was still loading logged "All candidate resources failed to load". | The player is emptied on unmount, `pagehide` and sign-out: `frontend/app/lib/media.ts`, `watch/[source]/[id]/page.tsx:91` |
| 16 | GEN-5 | `/profile/:id`, a tracked duplicate route, had no header. | It now re-exports the `/users/:id` page: `frontend/app/profile/[id]/page.tsx` |
| 17 | a11y / selectors | A member search result was a clickable `<li>` (no role, not keyboard reachable). Several labels had no `for`. | Result is a `<button>` (CSS in `settings.css`); labels linked to their inputs. |
| 18 | test seam | Retention cleanup timing was hard-coded (60 s, then every 6 h). | `MEDIA_RETENTION_FIRST_RUN_SECONDS` / `MEDIA_RETENTION_INTERVAL_SECONDS` (defaults unchanged): `torrent-service/config.py:66` |

Every row has a test that failed before the fix and passes after it. No security-relevant check was removed: the SSRF guards, upload re-encoding, OAuth state checks and the rate limit in production `nginx.conf` are untouched.

## What is not automated as written, and how it is covered instead

See "Decisions and notes" in the matrix. Copyright compliance (INTRO-7, LIB-6), "any language" (GEN-1), "any web server" (GEN-3), "sources only provide video" (LIB-5), "anything not authorized" (ELIM-3) and "turned in via git" (SUB-1) are each covered by the closest automated check, explained per row.

## Known limits

- **PeerTube is search-only in the QA stack.** The app's own SSRF guard (`_host_is_public`) refuses PeerTube hosts that resolve to private addresses. The fakes live on a private Docker network, so PeerTube films can't be opened there. Streaming and subtitles are tested on archive.org fixtures; PeerTube search, filtering and sorting are tested.
- **Thumbnails show a 1×1 placeholder in QA**, for the same SSRF reason (the image proxy refuses private hosts). Tests check the cover element, its `alt` and its proxied URL, not the pixels.
- **Test-harness filtering in the console guard.** It ignores messages Firefox attributes to "debugger eval code" (Playwright's own script). Before each `goto`/`reload` it waits for the page's web fonts, because Firefox logs an error when a font download is cut off. Both are explained in the matrix.
- **IMDb sorting** applies to the films loaded so far, because the sources carry no grade.
- **Git listing is done on the host.** `git ls-files` runs in `run.sh` on the host, because the worktree's git directory is outside the mounted repository. The secret scan reads that list and scans the files' content inside the runner.
- `frontend/app/lib/session.ts` was unused and is deleted (frontend rebuild).
- **`test_GEN_2_ELIM_3` skips tracked files that no longer exist on disk.** `git ls-files` still lists a file deleted but not yet committed, and the test crashed opening it (`FileNotFoundError`). Every file that exists is scanned as before. Changed during the frontend rebuild, with the coordinator's approval.

## Library filter redesign: test edits

The library's filter bar became one line of words that open on demand (`frontend/DESIGN.md`, "Filters"). The year and rating fields, Apply, Reset and the validation message now sit in a popover; on a phone (≤ 640 px) genre and source join them in a sheet. No assertion changed, no test was removed, nothing under `tests/backend/` was touched. Only `tests/e2e/specs/library.spec.ts` changed:

| Edit | Where | Reason |
|---|---|---|
| New helper `reveal(page, control)`: if the control is not visible, click `filters-toggle` when it is on screen (phone), else `year-filter` (desktop), then wait for the control to be visible. | top of the file | One opening step for both layouts. |
| `choose()` calls `reveal()` first. | helper, used by LIB-19..24 | On a phone `genre-filter` is inside the sheet. A no-op for `sort-by` and `sort-dir`, and on desktop. |
| `reveal(page, "imdb-min")` before filling the minimum grade. | LIB-22/23/24 | The field is in the popover / sheet. |
| `reveal(page, "reset-filters")` before Reset, `reveal(page, "year-min")` before filling the years. | LIB-22/23/24 | A valid Apply closes the popover / sheet, so it is opened again. |
| `reveal(page, "year-min")` before typing the invalid year. | LIB-22/23/24 | Same. |

New selectors, added to `tests/e2e/SELECTORS.md`: `year-filter`, `rating-filter` (desktop triggers of the popover), `filters-toggle` (phone trigger of the sheet), `filter-chip` (one applied filter; not used by a test).

`sort-by` and `sort-dir` now show friendlier wording ("A–Z", an arrow). The option names the tests pick (`Name`, `Year`, `IMDb`, `Asc`, `Desc`) are unchanged as accessible names, and the chosen one is still in the button's text for screen readers, which is what `choose()` checks.

Screenshots, before and after: `tests/artifacts/design/filters/`. The summary block at the top of this report is also what the two consecutive runs after this change printed.
