"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useUnsavedChanges } from "@/lib/pwa/use-unsaved-changes";
import { loginErrorUrl } from "@/lib/auth/login-url";
import { t } from "@/lib/i18n";
import { Input } from "@/components/ui/input";

type Status =
  | "idle"
  | "sending"
  | "sent"
  | "rateLimited"
  | "failed"
  | "google"
  | "discord"
  | "googleFailed"
  | "discordFailed"
  | "verifying"
  | "codeInvalid"
  | "codeTooManyAttempts";

// North Pole uses the Discord button. The inherited email flow stays available
// to white-label deployments that enable it; posts go straight to Better
// Auth's public endpoints (not a Server Action), so they pass through its
// rate limit and origin check.
export function LoginForm({ googleEnabled, discordEnabled, emailEnabled = true, next }: { googleEnabled: boolean; discordEnabled: boolean; emailEnabled?: boolean; next: string }) {
  const [status, setStatus] = useState<Status>("idle");
  // The address the link and code went to; null until a request went out.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [hasEmailInput, setHasEmailInput] = useState(false);
  useUnsavedChanges(hasEmailInput || sentTo !== null || status === "sending" || status === "google");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setStatus("sending");
    try {
      const response = await fetch("/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, callbackURL: next, errorCallbackURL: loginErrorUrl("LinkInvalid", next) }),
      });
      if (response.ok) setSentTo(email);
      setStatus(response.ok ? "sent" : response.status === 429 ? "rateLimited" : "failed");
    } catch {
      setStatus("failed");
    }
  }

  async function onCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const otp = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\D/g, "");
    setStatus("verifying");
    try {
      const response = await fetch("/api/auth/sign-in/email-otp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: sentTo, otp }),
      });
      if (response.ok) {
        window.location.assign(next);
        return;
      }
      const failure: Partial<Record<number, Status>> = { 400: "codeInvalid", 403: "codeTooManyAttempts", 429: "rateLimited" };
      setStatus(failure[response.status] ?? "failed");
    } catch {
      setStatus("failed");
    }
  }

  function onChangeEmail() {
    setSentTo(null);
    setStatus("idle");
  }

  async function onSocial(provider: "google" | "discord") {
    setStatus(provider);
    try {
      const response = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider, callbackURL: next, errorCallbackURL: loginErrorUrl(null, next) }),
      });
      const url = response.ok ? ((await response.json()) as { url?: unknown }).url : null;
      if (typeof url === "string") {
        window.location.assign(url);
        return;
      }
      setStatus(response.status === 429 ? "rateLimited" : provider === "google" ? "googleFailed" : "discordFailed");
    } catch {
      setStatus(provider === "google" ? "googleFailed" : "discordFailed");
    }
  }

  const notices: Partial<Record<Status, string>> = {
    sent: t.login.sent,
    rateLimited: t.login.rateLimited,
    failed: t.login.failed,
    googleFailed: t.login.failed,
    discordFailed: t.login.failed,
    codeInvalid: t.login.codeInvalid,
    codeTooManyAttempts: t.login.codeTooManyAttempts,
  };
  const notice = notices[status] ?? null;
  const busy = status === "sending" || status === "google" || status === "discord" || status === "verifying";

  return (
    <div className="space-y-3">
      {/* Distinct keys: the two forms share a shape, and React would otherwise
          reuse the email <input> for the code, typed address included. */}
      {emailEnabled ? sentTo ? (
        <form key="code" className="space-y-2" onSubmit={onCode}>
          <label htmlFor="code" className="block text-sm font-medium text-foreground">
            {t.login.codeLabel}
          </label>
          <Input
            id="code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            required
            placeholder="123456"
            className="text-center text-lg tabular-nums tracking-[0.3em]"
          />
          <Button type="submit" variant="brand" block disabled={busy}>
            {status === "verifying" ? t.login.codeVerifying : t.login.codeButton}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {sentTo} ·{" "}
            <button type="button" onClick={onChangeEmail} className="text-primary-text underline">
              {t.login.changeEmail}
            </button>
          </p>
        </form>
      ) : (
        <form key="email" className="space-y-2" onSubmit={onSubmit}>
          <label htmlFor="email" className="block text-sm font-medium text-foreground">
            {t.login.emailLabel}
          </label>
          <Input
            id="email"
            onChange={(event) => setHasEmailInput(event.currentTarget.value.length > 0)}
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder={t.login.emailPlaceholder}
            className="text-sm"
          />
          <Button type="submit" variant="brand" block disabled={busy}>
            {status === "sending" ? t.login.sending : t.login.sendLink}
          </Button>
        </form>
      ) : null}
      {googleEnabled && (
        <>
          <p className="text-center text-xs text-muted-foreground">{t.login.or}</p>
          <Button type="button" variant="outline" block onClick={() => onSocial("google")} disabled={busy}>
            {status === "google" ? t.login.googleRedirecting : t.login.googleLogin}
          </Button>
        </>
      )}
      {discordEnabled && (
        <Button type="button" variant={emailEnabled ? "outline" : "brand"} block onClick={() => onSocial("discord")} disabled={busy}>
          {status === "discord" ? t.login.discordRedirecting : t.login.discordLogin}
        </Button>
      )}
      {notice && (
        <p role="status" className="rounded-md border border-border bg-background p-2 text-sm text-foreground">
          {notice}
        </p>
      )}
    </div>
  );
}
