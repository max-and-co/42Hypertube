"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import "./account.css";
import Link from "../components/Link";
import Plate from "../components/Plate";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import Dropdown from "../components/Dropdown";
import { useLanguage } from "../i18n/LanguageContext";
import { LANGUAGES, languageName } from "../i18n/translations";
import { getSessionUser, sendForm, avatarUrl, type SessionUser } from "../lib/api";
import { localize } from "../lib/messages";
import { emailError, firstError, nameError, usernameError } from "../lib/validation";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

interface SearchResult {
  id: number;
  username: string;
  profile_picture: string | null;
}

interface PublicProfile {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  preferred_language: string;
  profile_picture: string | null;
}

export default function Settings() {
  const { lang, t } = useLanguage();
  const [user, setUser] = useState<SessionUser | null>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [language, setLanguage] = useState("en");

  const [profileError, setProfileError] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");
  const [avatarError, setAvatarError] = useState("");
  const [saving, setSaving] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<PublicProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();

  useEffect(() => {
    getSessionUser().then((data) => {
      if (!data) { router.replace("/login"); return; }
      setUser(data);
      setFirstName(data.first_name);
      setLastName(data.last_name);
      setUsername(data.username);
      setEmail(data.email);
      setLanguage(LANGUAGES.some((l) => l.value === data.preferred_language) ? data.preferred_language : "en");
    });
  }, [router]);

  // A language picked in the header menu is already saved: show it here too.
  useEffect(() => setLanguage(lang), [lang]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError("");
    setProfileSuccess("");
    const invalid = firstError(nameError(firstName), nameError(lastName), usernameError(username), emailError(email));
    if (invalid) {
      setProfileError(invalid);
      return;
    }
    setSaving(true);
    const result = await sendForm<{ user: SessionUser }>(
      "/api/users/me",
      {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        username: username.trim(),
        email: email.trim(),
        preferred_language: language,
      },
      "PATCH",
    );
    setSaving(false);
    if (result.ok) {
      // The header takes the page's language from the saved profile.
      setUser(result.user);
      setProfileSuccess(t("settings.saved"));
    } else {
      setProfileError(result.detail || t("settings.update-failed"));
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError("");
    // Checked before sending: nginx refuses bodies over 2 MB with a 413, which
    // would show as an error in the console. The server re-checks the bytes.
    if (!AVATAR_TYPES.includes(file.type)) {
      setAvatarError(t("settings.avatar-type"));
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError(t("settings.avatar-too-big"));
      return;
    }
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch("/api/users/me/avatar", { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) {
        setUser((prev) => prev ? { ...prev, profile_picture: data.profile_picture } : prev);
      } else {
        setAvatarError(data.detail || t("settings.upload-failed"));
      }
    } catch {
      setAvatarError(t("settings.upload-failed"));
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const q = e.target.value;
    setSearchQuery(q);
    setSelectedProfile(null);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (q.trim().length < 2 || q.length > 30) { setSearchResults([]); return; }
    setSearching(true);
    searchTimeout.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/search?q=${encodeURIComponent(q.trim())}`);
        if (res.ok) setSearchResults(await res.json());
      } catch {
        // Network gone or the page is being left: keep the previous results.
      } finally {
        setSearching(false);
      }
    }, 300);
  };

  const handleSelectUser = async (id: number) => {
    setLoadingProfile(true);
    setSelectedProfile(null);
    try {
      const res = await fetch(`/api/users/profile/${id}`);
      const data = res.ok ? await res.json() : null;
      if (data && data.ok !== false) setSelectedProfile(data);
    } catch {
      // Network gone or the page is being left.
    } finally {
      setLoadingProfile(false);
    }
  };

  if (!user) return null;

  return (
    <div className="shell">
      <SiteHeader viewer={user} />
      <main className="account">
        <div className="page-head">
          <h1>{t("settings.title")}</h1>
          <p>{t("settings.lede")}</p>
        </div>

        <div className="account__grid">
          <section className="account__portrait" aria-labelledby="portrait-title">
            <h2 id="portrait-title">{t("settings.portrait")}</h2>
            <Plate round name={user.username} src={avatarUrl(user.profile_picture)} testId={user.profile_picture ? "avatar-image" : undefined} />
            <button className="btn btn--quiet btn--small" onClick={() => fileInputRef.current?.click()} type="button">
              {t("settings.change-portrait")}
            </button>
            <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={handleAvatarChange} data-testid="avatar-input" aria-label={t("settings.change-portrait")} />
            <p className="hint">{t("settings.portrait-hint")}</p>
            {avatarError && <p className="notice" role="alert" data-testid="avatar-error">{localize(avatarError, t)}</p>}
          </section>

          <section aria-labelledby="details-title">
            <h2 id="details-title">{t("settings.details")}</h2>

            <form onSubmit={handleProfileSave} className="account__form" noValidate>
              <div className="account__pair">
                <div className="field">
                  <label htmlFor="settings-first">{t("register.first-name")}</label>
                  <input id="settings-first" data-testid="settings-first-name" type="text" className="input" value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={50} autoComplete="given-name" required />
                </div>
                <div className="field">
                  <label htmlFor="settings-last">{t("register.last-name")}</label>
                  <input id="settings-last" data-testid="settings-last-name" type="text" className="input" value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={50} autoComplete="family-name" required />
                </div>
              </div>
              <div className="field">
                <label htmlFor="settings-username">{t("register.username")}</label>
                <input id="settings-username" data-testid="settings-username" type="text" className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={30} autoComplete="username" autoCapitalize="none" required />
              </div>
              <div className="field">
                <label htmlFor="settings-email">{t("register.email")}</label>
                <input id="settings-email" data-testid="settings-email" type="email" className="input" aria-describedby="settings-email-hint" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" required />
                <p className="hint" id="settings-email-hint">{t("settings.email-hint")}</p>
              </div>
              <div className="field">
                <span className="field__label" id="settings-lang-label">{t("register.lang")}</span>
                <Dropdown
                  className="select--field"
                  labelledBy="settings-lang-label"
                  testId="settings-language"
                  value={language}
                  onChange={setLanguage}
                  options={LANGUAGES}
                />
              </div>

              {profileError && <p className="notice" role="alert" data-testid="settings-error">{localize(profileError, t)}</p>}
              {profileSuccess && (
                <p className="notice notice--ok" role="status" data-testid="settings-success">
                  <span className="dot" aria-hidden="true" />
                  {profileSuccess}
                </p>
              )}

              <div>
                <button type="submit" className="btn" disabled={saving} data-testid="settings-save">
                  {saving ? t("settings.saving") : t("settings.save")}
                </button>
              </div>
            </form>
          </section>

          <section className="account__members" aria-labelledby="members-title">
            <h2 id="members-title">{t("settings.members")}</h2>
            <p className="account__members-lede">{t("settings.members-lede")}</p>

            <div className="account__search">
              <input
                type="search"
                className="input"
                placeholder={t("settings.search-placeholder")}
                value={searchQuery}
                onChange={handleSearchChange}
                maxLength={30}
                autoComplete="off"
                autoCapitalize="none"
                aria-label={t("settings.search-placeholder")}
                data-testid="member-search"
              />
              {(searching || loadingProfile) && <span className="dot dot--busy" aria-hidden="true" />}
            </div>

            {selectedProfile && (
              <div className="member-card">
                <Plate round name={selectedProfile.username} src={avatarUrl(selectedProfile.profile_picture)} />
                <div className="min-w-0">
                  <p className="member-card__name">{selectedProfile.first_name} {selectedProfile.last_name}</p>
                  <p className="text-muted" data-testid="profile-username">@{selectedProfile.username}</p>
                  <p className="hint mt-2">{t("profile.language")}: {languageName(selectedProfile.preferred_language)}</p>
                  <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-small">
                    <Link href={`/users/${selectedProfile.id}`} className="text-link">{t("settings.open-profile")}</Link>
                    <button type="button" className="text-link" onClick={() => setSelectedProfile(null)}>{t("settings.close")}</button>
                  </p>
                </div>
              </div>
            )}

            {!selectedProfile && searchResults.length > 0 && (
              <ul className="member-list">
                {searchResults.map((r) => (
                  <li key={r.id} data-testid="member-result">
                    <button type="button" onClick={() => handleSelectUser(r.id)}>
                      <Plate round name={r.username} src={avatarUrl(r.profile_picture)} />
                      <span>{r.username}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {!selectedProfile && searchQuery.length >= 2 && !searching && searchResults.length === 0 && (
              <p className="hint mt-4">{t("settings.no-members")}</p>
            )}
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
