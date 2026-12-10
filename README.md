<img src="./public/logo.png" alt="North Pole" width="96" align="right" />

# North Pole

**Shared food ordering, shopping, and distribution for Mars College camps.**

North Pole is an MIT-licensed fork of [WeGrocery](https://github.com/flylabs-ai/wegrocery), adapted from a single buying-group deployment into a multi-camp, Cloudflare-native operations tool. Camps keep their own kitchens and meal plans while choosing whether to participate in each shared sourcing cycle.

**Production:** [north-pole.terex.workers.dev](https://north-pole.terex.workers.dev)

## What it does

- Discord-only sign-in, restricted to members of the configured Discord server
- Camp-specific ordering and opt-in participation per cycle
- Camp-owned meal notes independent of shared sourcing
- Catalog imports with price provenance and verification dates
- Store-grouped shopping lists with package conversion, cold-chain ordering, substitutions, and unavailable items
- Receipt upload/archive workflows, with actual-cost allocation back to camps
- Camp-by-camp distribution sheets
- Rotating shopper and distributor assignments
- Leftover sharing with ingredients, allergen status, and safety timestamps
- Waste logging and evidence-informed prompts to reduce over-ordering
- Append-only money ledger inherited from WeGrocery

## Architecture

- Next.js 16 App Router, React 19, TypeScript strict mode
- Cloudflare Workers through `@opennextjs/cloudflare`
- Cloudflare D1 (SQLite) for application data
- Cloudflare R2 for receipt storage, once the account enables R2
- Better Auth with Discord OAuth (`identify`, `email`, `guilds`)
- Drizzle ORM and hand-written migrations
- Tailwind CSS v4

The deployment is designed for Cloudflare's free tier. See [docs/cloudflare.md](./docs/cloudflare.md) for build, deployment, secrets, and operational notes.

## Development

```bash
npm install
npm run dev
```

Useful verification commands:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run cf:build
npm run license-check
npm run custom-code-budget
```

The project intentionally minimizes fork-authored code. The custom-code budget counts only lines written in this fork; upstream lines, dependencies, generated files, lockfiles, and binary assets do not count. The hard cap is 5%. See [UPSTREAM.md](./UPSTREAM.md) and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Camp resource guides

- [CalFresh application guide for Mars College participants](./docs/calfresh-benefitscal.md) — individuals apply themselves; North Pole does not complete or submit benefits applications.

## Evidence and operating rules

Food safety, food-waste, nutrition, and behavioral-design choices are documented in [EVIDENCE.md](./EVIDENCE.md). The app treats operational estimates, supplier prices, and population-level nutrition guidance as configurable or descriptive information—not medical advice and not unverified fact.

Do not put real dietary, allergy, or personal member data in seed files or documentation.

## Provenance and license

North Pole is derived from `flylabs-ai/wegrocery`, pinned in [UPSTREAM.md](./UPSTREAM.md), and remains under the MIT license in [LICENSE](./LICENSE). Upstream copyright and license notices are preserved. North Pole's visible product branding is independent; retaining upstream copyright and attribution in the repository is separate from in-product advertising or endorsement.

Contributions should preserve the license gate and the under-5% custom-code budget where practical.
