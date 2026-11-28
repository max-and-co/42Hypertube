"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "./Link";
import Dropdown from "./Dropdown";
import Plate from "./Plate";
import { useLanguage } from "../i18n/LanguageContext";
import { LANGUAGES, type Lang } from "../i18n/translations";
import { avatarUrl, getSessionUser, sendForm, signOut, type SessionUser } from "../lib/api";

/** Who is looking at the page: a signed-in member, `true` when the page only
 *  knows that someone is signed in, `false` for a signed-out visitor. */
export type Viewer = SessionUser | boolean;

// The one header of the site: a floating glass bar, on every page. Signed in, it
// carries the one-click logout the subject asks for on every page, and the
// account menu. A page that does not know who is looking (forgot / reset
// password) leaves `viewer` out and the header asks the session itself.
export default function SiteHeader({ viewer, children }: { viewer?: Viewer; children?: ReactNode }) {
  const { lang, setLang, t } = useLanguage();
  const pathname = usePathname();
  const [detected, setDetected] = useState<Viewer>(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  const who = viewer ?? detected;
  const signedIn = Boolean(who);
  const user = typeof who === "object" ? who : null;

  useEffect(() => {
    if (viewer === undefined) getSessionUser().then((found) => setDetected(found ?? false));
  }, [viewer]);

  // The member's saved language wins over whatever this browser last used.
  const preferred = user?.preferred_language;
  useEffect(() => {
    if (LANGUAGES.some((l) => l.value === preferred)) setLang(preferred as Lang);
  }, [preferred, setLang]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const changeLanguage = (next: Lang) => {
    setLang(next);
    // Saved to the profile, so the choice follows the member to other devices.
    sendForm("/api/users/me", { preferred_language: next }, "PATCH");
  };

  const current = (href: string) => (pathname === href ? "page" : undefined);

  return (
    <header className="site-header glass">
      <Link href={signedIn ? "/home" : "/login"} className="wordmark">
        Lumière
        <span className="dot" aria-hidden="true" />
      </Link>

      {signedIn && (
        <nav className="site-nav site-nav--main" aria-label={t("nav.main")}>
          <Link href="/home" aria-current={current("/home")}>{t("nav.library")}</Link>
          <Link href="/settings" aria-current={current("/settings")}>{t("nav.settings")}</Link>
        </nav>
      )}

      {children && <div className="site-header__slot">{children}</div>}

      <div className="site-header__end">
        {signedIn ? (
          <>
            <button type="button" className="nav-link" onClick={() => signOut()} data-testid="logout-button">
              {t("logout")}
            </button>
            <div className="account" ref={accountRef}>
              <button
                type="button"
                className="account__button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-label={t("nav.account")}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                data-testid="user-menu"
              >
                <Plate round name={user?.username ?? "·"} src={avatarUrl(user?.profile_picture)} />
              </button>

              {menuOpen && (
                <div className="account__menu glass">
                  {user && (
                    <div className="account__who">
                      <p className="label">{t("nav.signed-in-as")}</p>
                      <strong>{user.username}</strong>
                    </div>
                  )}
                  <Link href="/home" className="only-small" onClick={() => setMenuOpen(false)}>{t("nav.library")}</Link>
                  <Link href="/settings" onClick={() => setMenuOpen(false)}>{t("nav.settings")}</Link>
                  <div className="account__lang">
                    <span className="label" id="header-lang-label">{t("lang")}</span>
                    <Dropdown
                      align="right"
                      labelledBy="header-lang-label"
                      testId="language-select"
                      value={lang}
                      onChange={(value) => changeLanguage(value as Lang)}
                      options={LANGUAGES}
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <nav className="site-nav" aria-label={t("nav.main")}>
            <Link href="/login" aria-current={current("/login")}>{t("nav.sign-in")}</Link>
            <Link href="/register" aria-current={current("/register")}>{t("nav.join")}</Link>
          </nav>
        )}
      </div>
    </header>
  );
}
