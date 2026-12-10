import { afterEach, describe, expect, it, vi } from "vitest";
import { discordCredentials, discordProvider } from "./config";

const env = { DISCORD_CLIENT_ID: "123456", DISCORD_CLIENT_SECRET: "secret", DISCORD_GUILD_ID: "987654321098765432" };

describe("Discord camp sign-in", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("requires client credentials and a snowflake guild id", () => {
    expect(discordCredentials(env)).toEqual({ clientId: "123456", clientSecret: "secret", guildId: "987654321098765432" });
    expect(discordCredentials({ ...env, DISCORD_GUILD_ID: "mars" })).toBeNull();
    expect(discordCredentials({ ...env, DISCORD_CLIENT_SECRET: "" })).toBeNull();
  });

  it("uses only the Discord user id as the email-shaped identity and annotates guild membership", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith("/users/@me")
        ? { id: "111222333444555666", username: "phonecamper", global_name: null, discriminator: "0", avatar: null, verified: false }
        : [{ id: "1" }, { id: env.DISCORD_GUILD_ID }],
    })));
    const provider = discordProvider(discordCredentials(env)!);
    const result = await provider.getUserInfo({ accessToken: "token" });
    expect(result?.user.email).toBe("111222333444555666@discord-user.local");
    expect(result?.user.emailVerified).toBe(true);
    expect((result?.data as { northPoleGuildMember?: boolean }).northPoleGuildMember).toBe(true);
  });

  it("requests identify and guilds without Discord email access", () => {
    const provider = discordProvider(discordCredentials(env)!);
    expect(provider.disableDefaultScope).toBe(true);
    expect(provider.scope).toEqual(["identify", "guilds"]);
  });

  it("does not use even a verified Discord email address for admission identity", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith("/users/@me")
        ? { id: "111222333444555666", username: "camper", global_name: null, discriminator: "0", avatar: null, verified: true, email: "person@example.com" }
        : [{ id: env.DISCORD_GUILD_ID }],
    })));
    const provider = discordProvider(discordCredentials(env)!);
    const result = await provider.getUserInfo({ accessToken: "token" });
    expect(result?.user.email).toBe("111222333444555666@discord-user.local");
    expect(result?.user.emailVerified).toBe(true);
  });

  it("fails closed when the guild list cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: !url.endsWith("/users/@me/guilds"),
      json: async () => (url.endsWith("/users/@me") ? { id: "111222333444555666", username: "camper", discriminator: "0", avatar: null } : []),
    })));
    const provider = discordProvider(discordCredentials(env)!);
    await expect(provider.getUserInfo({ accessToken: "token" })).resolves.toBeNull();
  });
});
