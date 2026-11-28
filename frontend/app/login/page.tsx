"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "../components/Link";
import AuthShell from "../components/AuthShell";
import { useLanguage } from "../i18n/LanguageContext";
import { getSessionUser, sendForm } from "../lib/api";
import { localize } from "../lib/messages";

export default function Login() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const { t } = useLanguage();

  useEffect(() => {
    getSessionUser().then((user) => {
      if (user) router.replace("/home");
    });
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "oauth_failed") {
      setError(t("login.oauth-failed"));
    }
  }, [router, t]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!identifier.trim() || !password) {
      setError(t("login.failed"));
      return;
    }
    setSubmitting(true);
    const result = await sendForm("/api/auth/login", { identifier: identifier.trim(), password });
    setSubmitting(false);
    if (result.ok) {
      router.push("/home");
    } else {
      setError(result.detail || t("login.failed"));
    }
  };

  return (
    // Signed-in visitors are sent to the library, whose header has the logout.
    <AuthShell viewer={false} title={t("login.title")} lede={t("login.lede")}>
      {error && <p className="notice" role="alert" data-testid="login-error">{localize(error, t)}</p>}

      <form onSubmit={handleLogin} noValidate>
        <div className="field">
          <label htmlFor="login-identifier">{t("login.identifier")}</label>
          <input
            id="login-identifier"
            data-testid="login-identifier"
            type="text"
            className="input"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            maxLength={254}
            autoComplete="username"
            autoCapitalize="none"
            required
          />
        </div>

        <div className="field">
          <div className="auth__row">
            <label htmlFor="login-password" className="field__label">{t("login.password")}</label>
            <Link href="/forgot-password" className="text-link hint" data-testid="forgot-password-link">
              {t("login.forgot")}
            </Link>
          </div>
          <input
            id="login-password"
            data-testid="login-password"
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            maxLength={128}
            autoComplete="current-password"
            required
          />
        </div>

        <button type="submit" className="btn btn--block" disabled={submitting} data-testid="login-submit">
          {t("login.submit")}
        </button>
      </form>

      <p className="auth__or label">{t("login.oauth")}</p>

      <div className="auth__pair">
        <a href="/api/oauth/42/login" className="btn btn--quiet" data-testid="oauth-42">42</a>
        <a href="/api/oauth/github/login" className="btn btn--quiet" data-testid="oauth-github">GitHub</a>
      </div>

      <p className="auth__foot">
        {t("login.new")}{" "}
        <Link href="/register" className="text-link">{t("login.create")}</Link>
      </p>
    </AuthShell>
  );
}
