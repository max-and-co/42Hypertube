"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "../components/Link";
import AuthShell from "../components/AuthShell";
import { useLanguage } from "../i18n/LanguageContext";
import { sendForm } from "../lib/api";
import { localize } from "../lib/messages";
import { passwordError } from "../lib/validation";

function ResetPasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [token, setToken] = useState("");
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useLanguage();

  useEffect(() => {
    const tk = searchParams.get("token");
    if (!tk) {
      setError(t("reset.invalid"));
    } else {
      setToken(tk);
    }
  }, [searchParams, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password !== confirm) {
      setError(t("reset.mismatch"));
      return;
    }
    const invalid = passwordError(password);
    if (invalid) {
      setError(invalid);
      return;
    }

    const result = await sendForm("/api/auth/reset-password", { token, new_password: password });
    if (result.ok) {
      setSuccess(true);
      setTimeout(() => router.push("/login"), 3000);
    } else {
      setError(result.detail || t("reset.failed"));
    }
  };

  return (
    <AuthShell title={t("reset.title")} lede={t("reset.lede")}>
      {error && <p className="notice" role="alert" data-testid="reset-error">{localize(error, t)}</p>}

      {success ? (
        <div className="notice notice--ok" role="status" data-testid="reset-success">
          <span className="dot" aria-hidden="true" />
          <div>
            <p className="font-medium">{t("reset.success")}</p>
            <p className="text-muted">{t("reset.success-sub")}</p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="reset-new">{t("reset.new")}</label>
            <input
              id="reset-new"
              data-testid="reset-password"
              type="password"
              className="input"
              aria-describedby="reset-hint"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={128}
              autoComplete="new-password"
              required
              disabled={!token}
            />
            <p className="hint" id="reset-hint">{t("register.password-hint")}</p>
          </div>

          <div className="field">
            <label htmlFor="reset-confirm">{t("reset.confirm")}</label>
            <input
              id="reset-confirm"
              data-testid="reset-confirm"
              type="password"
              className="input"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              maxLength={128}
              autoComplete="new-password"
              required
              disabled={!token}
            />
          </div>

          <button type="submit" className="btn btn--block" disabled={!token} data-testid="reset-submit">
            {t("reset.submit")}
          </button>
        </form>
      )}

      <p className="auth__foot">
        <Link href="/login" className="text-link">{t("reset.return")}</Link>
      </p>
    </AuthShell>
  );
}

export default function ResetPassword() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
