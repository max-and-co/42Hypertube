"use client";

import Link from "./Link";
import { useLanguage } from "../i18n/LanguageContext";

// Every page ends with this footer (subject: header, main section and footer).
export default function SiteFooter({ signedIn = true }: { signedIn?: boolean }) {
  const { t } = useLanguage();
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div>
          <span className="wordmark">
            Lumière
            <span className="dot" aria-hidden="true" />
          </span>
          <p>{t("footer.about")}</p>
        </div>
        <nav aria-label={t("footer.nav")}>
          {signedIn ? (
            <>
              <Link href="/home" className="text-link">{t("nav.library")}</Link>
              <Link href="/settings" className="text-link">{t("nav.settings")}</Link>
            </>
          ) : (
            <>
              <Link href="/login" className="text-link">{t("nav.sign-in")}</Link>
              <Link href="/register" className="text-link">{t("nav.join")}</Link>
            </>
          )}
        </nav>
      </div>
    </footer>
  );
}
