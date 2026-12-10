# Cloudflare deployment

North Pole runs the forked Next.js app through `@opennextjs/cloudflare` on Workers Free. Production data is in Cloudflare D1 (SQLite); there is no Neon/Postgres requirement for the Cloudflare deployment.

Production: <https://north-pole.terex.workers.dev>

## Commands

```bash
npm run cf:build    # Next/Turbopack + OpenNext bundle and WASM preparation
npm run cf:preview  # local workerd server
npm run cf:deploy   # build and deploy the Worker
```

The D1 schema is generated as a single SQLite migration in `d1-migrations/0000_north_pole.sql` (`scripts/generate-d1-schema.mjs`). This fork started with a fresh database, so the upstream Neon migrations are not replayed as a data migration.

## Required configuration

The Worker uses the D1 binding `DB` from `wrangler.jsonc`. Secrets are set with `wrangler secret put` or in the Workers dashboard:

- `AUTH_SECRET`
- `APP_BASE_URL`
- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `DISCORD_GUILD_ID`
- `BOOTSTRAP_ADMIN_EMAIL` only for first bootstrap, then remove it

Discord is the only member sign-in method. Email magic-link/OTP and Google sign-in endpoints are disabled. The Discord OAuth redirect is `<APP_BASE_URL>/api/auth/callback/discord`; sign-in requires `identify` and `guilds`, checks exact membership in `DISCORD_GUILD_ID`, and never stores Discord access tokens or uses Discord email addresses for admission.

A member is matched only by the Discord user id stored on their member row. Guild members without a row are provisioned automatically with a stable Discord-derived local address; Discord email addresses are not requested or used.

## Current production notes

- `/api/health` returns `{"ok":true,"db":true}`.
- `/api/auth/sign-in/magic-link` and `/api/auth/sign-in/email-otp` return 404 by design.
- The R2 receipts bucket is not bound yet because R2 must first be enabled in the Cloudflare dashboard. Receipt upload/serve code is present but unavailable until the `RECEIPTS_BUCKET` binding is restored.
- Cron routes exist, but Workers Free cron capacity and account-wide trigger limits must be checked before activating schedules.

## Local development data

`scripts/seed-north-pole.sql` seeds demo cycles, suppliers, products, and camp metadata for a fresh local D1 database. Do not put real dietary, allergy, or personal member data in seed files.
