"use client";

import Link from "./Link";
import { useEffect, useState } from "react";
import { useLanguage } from "../i18n/LanguageContext";
import { getSessionUser, signOut } from "../lib/api";

// Header for pages without their own masthead (auth pages, settings).
// Signed in, it carries the one-click logout the subject asks for on every
// page. Pages that do not know whether the visitor is signed in (forgot /
// reset password...) leave `signedIn` out and the header asks the session.
export default function SiteHeader({ signedIn: known }: { signedIn?: boolean }) {
  const { t } = useLanguage();
  const [detected, setDetected] = useState(false);
  const signedIn = known ?? detected;

  useEffect(() => {
    if (known === undefined) getSessionUser().then((user) => setDetected(Boolean(user)));
  }, [known]);

  const handleLogout = () => signOut();

  return (
    <header className="app-header">
      <Link href={signedIn ? "/home" : "/login"} className="app-header-brand">
        Lumière
      </Link>
      <nav className="app-header-nav" aria-label="Main">
        {signedIn ? (
          <>
            <Link href="/home">{t("footer.library")}</Link>
            <Link href="/settings">{t("settings")}</Link>
            <button type="button" onClick={handleLogout} data-testid="logout-button">{t("logout")}</button>
          </>
        ) : (
          <>
            <Link href="/login">{t("footer.sign-in")}</Link>
            <Link href="/register">{t("footer.join")}</Link>
          </>
        )}
      </nav>
    </header>
  );
}
