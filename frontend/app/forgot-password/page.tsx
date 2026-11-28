"use client";

import { useState } from "react";
import Link from "../components/Link";
import AuthShell from "../components/AuthShell";
import { useLanguage } from "../i18n/LanguageContext";
import { sendForm } from "../lib/api";
import { localize } from "../lib/messages";
import { emailError } from "../lib/validation";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const { t } = useLanguage();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const invalid = emailError(email);
    if (invalid) {
      setError(invalid);
      return;
    }
    const result = await sendForm("/api/auth/forgot-password", { email: email.trim() });
    if (result.ok) {
      setSuccess(true);
    } else {
      setError(result.detail || t("forgot.failed"));
    }
  };

  return (
    <AuthShell title={t("forgot.title")} lede={t("forgot.lede")}>
      {error && <p className="notice" role="alert" data-testid="forgot-error">{localize(error, t)}</p>}

      {success ? (
        <div className="notice notice--ok" role="status" data-testid="forgot-success">
          <span className="dot" aria-hidden="true" />
          <div>
            <p className="font-medium">{t("forgot.success")}</p>
            <p className="text-muted">{t("forgot.success-sub")}</p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="forgot-email">{t("forgot.email")}</label>
            <input
              id="forgot-email"
              data-testid="forgot-email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={254}
              autoComplete="email"
              required
            />
          </div>
          <button type="submit" className="btn btn--block" data-testid="forgot-submit">
            {t("forgot.submit")}
          </button>
        </form>
      )}

      <p className="auth__foot">
        <Link href="/login" className="text-link">{t("forgot.return")}</Link>
      </p>
    </AuthShell>
  );
}
