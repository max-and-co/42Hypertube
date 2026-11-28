"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import "../../settings/account.css";
import Link from "../../components/Link";
import Plate from "../../components/Plate";
import SiteHeader from "../../components/SiteHeader";
import SiteFooter from "../../components/SiteFooter";
import { useLanguage } from "../../i18n/LanguageContext";
import { languageName } from "../../i18n/translations";
import { getSessionUser, avatarUrl, type SessionUser } from "../../lib/api";

type PublicProfile = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  preferred_language: string;
  profile_picture: string | null;
};

// Any member's public profile (subject III.1). The e-mail is never shown.
export default function UserProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useLanguage();
  const [viewer, setViewer] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) {
      setMissing(true);
      return;
    }
    getSessionUser().then(async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }
      setViewer(user);
      try {
        const res = await fetch(`/api/users/profile/${id}`);
        const data = res.ok ? await res.json() : null;
        if (data && data.ok !== false) setProfile(data);
        else setMissing(true);
      } catch {
        // Network gone or the page is being left: nothing to show.
      }
    });
  }, [params.id, router]);

  return (
    <div className="shell">
      <SiteHeader viewer={viewer ?? true} />
      <main>
        {missing && (
          <div className="lone" data-testid="profile-not-found">
            <h1>{t("profile.not-found")}</h1>
            <p>{t("profile.not-found-lede")}</p>
            <p><Link href="/home" className="btn btn--quiet btn--small">{t("notfound.to-library")}</Link></p>
          </div>
        )}
        {!missing && !profile && (
          <p className="status-line" role="status">
            <span className="dot dot--busy" aria-hidden="true" />
            {t("profile.loading")}
          </p>
        )}
        {profile && (
          <div className="profile" data-testid="profile">
            <Plate round name={profile.username} src={avatarUrl(profile.profile_picture)} testId={profile.profile_picture ? "profile-avatar" : undefined} />
            <div className="min-w-0">
                <h1 data-testid="profile-fullname">{profile.first_name} {profile.last_name}</h1>
              <p className="profile__handle" data-testid="profile-username">@{profile.username}</p>
              <dl className="profile__facts">
                <dt>{t("profile.language")}</dt>
                <dd data-testid="profile-language">{languageName(profile.preferred_language)}</dd>
              </dl>
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
