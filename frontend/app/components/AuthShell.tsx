"use client";

import type { ReactNode } from "react";
import "./auth.css";
import SiteHeader, { type Viewer } from "./SiteHeader";
import SiteFooter from "./SiteFooter";

// Sign in, register, forgot and reset password: the form, centred.
export default function AuthShell({ viewer, title, lede, children }: { viewer?: Viewer; title: string; lede: string; children: ReactNode }) {
  return (
    <div className="shell">
      <SiteHeader viewer={viewer} />
      <main className="auth">
        <section className="auth__form">
          <h1>{title}</h1>
          <p className="auth__lede">{lede}</p>
          {children}
        </section>
      </main>
      <SiteFooter signedIn={false} />
    </div>
  );
}
