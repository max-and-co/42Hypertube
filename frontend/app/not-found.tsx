"use client";

import { useEffect, useState } from "react";
import "./settings/account.css";
import Link from "./components/Link";
import SiteHeader, { type Viewer } from "./components/SiteHeader";
import SiteFooter from "./components/SiteFooter";
import { useLanguage } from "./i18n/LanguageContext";
import { getSessionUser } from "./lib/api";

// Unknown addresses get the site's own page (header, main, footer,
// translated) instead of Next's bare default.
export default function NotFound() {
  const { t } = useLanguage();
  const [viewer, setViewer] = useState<Viewer>(false);
  const signedIn = Boolean(viewer);

  useEffect(() => {
    getSessionUser().then((user) => setViewer(user ?? false));
  }, []);

  return (
    <div className="shell">
      <SiteHeader viewer={viewer} />
      <main>
        <div className="lone" data-testid="not-found">
          <p className="lone__code">404</p>
          <h1>{t("notfound.title")}</h1>
          <p>{t("notfound.text")}</p>
          <p>
            <Link href={signedIn ? "/home" : "/login"} className="btn btn--quiet btn--small">
              {signedIn ? t("notfound.to-library") : t("notfound.to-login")}
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  );
}
