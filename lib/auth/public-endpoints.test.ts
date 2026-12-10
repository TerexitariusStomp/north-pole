import { describe, expect, it } from "vitest";
import { isPublicAuthEndpoint } from "./public-endpoints";

describe("isPublicAuthEndpoint", () => {
  it("keeps email sign-in closed and exposes only Discord OAuth when configured", () => {
    expect(isPublicAuthEndpoint("POST", "/api/auth/sign-in/magic-link", {})).toBe(false);
    expect(isPublicAuthEndpoint("POST", "/api/auth/sign-in/email-otp", {})).toBe(false);
    expect(isPublicAuthEndpoint("GET", "/api/auth/magic-link/verify", {})).toBe(false);
    expect(isPublicAuthEndpoint("POST", "/api/auth/sign-in/social", {})).toBe(false);
    expect(isPublicAuthEndpoint("GET", "/api/auth/callback/discord", {})).toBe(false);
    expect(isPublicAuthEndpoint("POST", "/api/auth/demo/sign-in", {})).toBe(false);
    expect(isPublicAuthEndpoint("GET", "/api/auth/list-sessions", {})).toBe(false);
    expect(isPublicAuthEndpoint("POST", "/api/auth/revoke-sessions", {})).toBe(false);
  });

  it("opens Discord only with its variables, never Google, and keeps local sign-in shortcuts conditional", () => {
    const discord = { DISCORD_CLIENT_ID: "id", DISCORD_CLIENT_SECRET: "s", DISCORD_GUILD_ID: "123456789012345678" };
    expect(isPublicAuthEndpoint("POST", "/api/auth/sign-in/social", discord)).toBe(true);
    expect(isPublicAuthEndpoint("GET", "/api/auth/callback/discord", discord)).toBe(true);
    const google = { AUTH_GOOGLE_ID: "id", AUTH_GOOGLE_SECRET: "s" };
    expect(isPublicAuthEndpoint("GET", "/api/auth/callback/google", google)).toBe(false);
    expect(isPublicAuthEndpoint("POST", "/api/auth/demo/sign-in", { DEMO_MODE: "true" })).toBe(true);
    expect(isPublicAuthEndpoint("POST", "/api/auth/dev/sign-in", { AUTH_DEV_LOGIN_EMAIL: "a@b.c" })).toBe(true);
    expect(
      isPublicAuthEndpoint("POST", "/api/auth/dev/sign-in", { AUTH_DEV_LOGIN_EMAIL: "a@b.c", NODE_ENV: "production" }),
    ).toBe(false);
  });
});
