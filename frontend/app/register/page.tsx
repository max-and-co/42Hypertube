"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "../components/Link";
import AuthShell from "../components/AuthShell";
import Dropdown from "../components/Dropdown";
import { useLanguage } from "../i18n/LanguageContext";
import { LANGUAGES, type Lang } from "../i18n/translations";
import { getSessionUser, sendForm } from "../lib/api";
import { localize } from "../lib/messages";
import { emailError, firstError, nameError, passwordError, usernameError } from "../lib/validation";

export default function Register() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [language, setLanguage] = useState("en");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const { t, setLang } = useLanguage();

  useEffect(() => {
    getSessionUser().then((user) => {
      if (user) router.replace("/home");
    });
  }, [router]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const invalid = firstError(
      nameError(firstName),
      nameError(lastName),
      usernameError(username),
      emailError(email),
      passwordError(password),
      password === confirm ? null : t("register.mismatch"),
    );
    if (invalid) {
      setError(invalid);
      return;
    }

    setSubmitting(true);
    const result = await sendForm("/api/auth/register", {
      email: email.trim(),
      username: username.trim(),
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      password,
      preferred_language: language,
    });
    setSubmitting(false);

    if (result.ok) {
      router.push("/login");
    } else {
      setError(result.detail || t("register.failed"));
    }
  };

  return (
    // Signed-in visitors are sent to the library, whose header has the logout.
    <AuthShell viewer={false} title={t("register.title")} lede={t("register.lede")}>
      {error && <p className="notice" role="alert" data-testid="register-error">{localize(error, t)}</p>}

      <form onSubmit={handleRegister} noValidate>
        <div className="auth__pair">
          <div className="field">
            <label htmlFor="reg-first">{t("register.first-name")}</label>
            <input id="reg-first" data-testid="register-first-name" type="text" className="input"
              value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={50} autoComplete="given-name" required />
          </div>
          <div className="field">
            <label htmlFor="reg-last">{t("register.last-name")}</label>
            <input id="reg-last" data-testid="register-last-name" type="text" className="input"
              value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={50} autoComplete="family-name" required />
          </div>
        </div>

        <div className="field">
          <label htmlFor="reg-username">{t("register.username")}</label>
          <input id="reg-username" data-testid="register-username" type="text" className="input" aria-describedby="reg-username-hint"
            value={username} onChange={(e) => setUsername(e.target.value)} maxLength={30} autoComplete="username" autoCapitalize="none" required />
          <p className="hint" id="reg-username-hint">{t("register.username-hint")}</p>
        </div>

        <div className="field">
          <label htmlFor="reg-email">{t("register.email")}</label>
          <input id="reg-email" data-testid="register-email" type="email" className="input"
            value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" required />
        </div>

        <div className="field">
          <label htmlFor="reg-password">{t("register.password")}</label>
          <input id="reg-password" data-testid="register-password" type="password" className="input" aria-describedby="reg-password-hint"
            value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} autoComplete="new-password" required />
          <p className="hint" id="reg-password-hint">{t("register.password-hint")}</p>
        </div>

        <div className="field">
          <label htmlFor="reg-confirm">{t("register.confirm")}</label>
          <input id="reg-confirm" data-testid="register-confirm" type="password" className="input"
            value={confirm} onChange={(e) => setConfirm(e.target.value)} maxLength={128} autoComplete="new-password" required />
        </div>

        <div className="field">
          <span className="field__label" id="reg-lang-label">{t("register.lang")}</span>
          <Dropdown
            className="select--field"
            labelledBy="reg-lang-label"
            testId="register-language"
            value={language}
            onChange={(value) => {
              setLanguage(value);
              setLang(value as Lang);
            }}
            options={LANGUAGES}
          />
        </div>

        <button type="submit" className="btn btn--block" disabled={submitting} data-testid="register-submit">
          {t("register.submit")}
        </button>
      </form>

      <p className="auth__foot">
        {t("register.already")}{" "}
        <Link href="/login" className="text-link">{t("register.signin")}</Link>
      </p>
    </AuthShell>
  );
}
