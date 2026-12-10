# Third-party software and license inventory

North Pole is built from commercially usable open-source software. Copyleft is
allowed; non-commercial and proprietary-only code is not. This inventory is
maintained with `scripts/oss-gates.mjs license`.

## Base repository

| Repository | License | Use |
|---|---|---|
| `flylabs-ai/wegrocery` at `b59b005f6609312eeaabea6e65b7f00e494e36fb` | MIT | Application base: buying-group cycles, ordering, ledger, pickup register, notifications, admin, PWA |

## Direct runtime/build projects

| Project/package | License | Use |
|---|---|---|
| `opennextjs/opennextjs-cloudflare` (`@opennextjs/cloudflare`) | MIT | Next.js adaptation for Cloudflare Workers |
| `cloudflare/workers-sdk` (`wrangler`) | MIT OR Apache-2.0 | Cloudflare local dev/build/deploy tooling |
| `better-auth/better-auth` | MIT | Authentication, including Discord social sign-in |
| `neondatabase/serverless` | MIT | Serverless Postgres driver |
| `drizzle-team/drizzle-orm` | Apache-2.0 | Database ORM |
| `drizzle-team/drizzle-kit` | MIT | Migration/schema tooling |
| `vercel/next.js` | MIT | Application framework |
| `facebook/react` | MIT | UI runtime |
| `stripe/stripe-node` | MIT | Optional upstream payment integration |
| `resend/resend-node` | MIT | Optional upstream email integration |
| `web-push` | MPL-2.0 | Browser push notifications; commercial use allowed |
| `base-ui` / `@base-ui/react` | MIT | UI primitives |
| `dnd-kit` packages | MIT | Drag/drop ordering UI |
| `joe-bell/cva` (`class-variance-authority`) | Apache-2.0 | UI variants |
| `lukeed/clsx` (`clsx`) | MIT | UI utility |
| `lucide-react` | ISC | Icons |
| `exceljs` | MIT | Supplier spreadsheet import/export; dependency override uses `unzipper` 0.12.x (MIT) to avoid an unlicensed legacy transitive package |
| `fast-xml-parser` | MIT | Spreadsheet/XML parsing support |
| `fflate` | MIT | Compression support |
| `tailwindcss` | MIT | Styling |
| `dcastil/tailwind-merge` (`tailwind-merge`) | MIT | Styling utility |
| `typescript` | Apache-2.0 | Type checking |
| `eslint/eslint`, `vitest-dev/vitest`, `privatenumber/tsx` | MIT | Development and test tooling |
| `DefinitelyTyped/DefinitelyTyped` (`@types/node`, `@types/react`, `@types/react-dom`, `@types/web-push`) | MIT | Development type declarations |
| `evanw/esbuild`, `postcss/postcss`, `uuidjs/uuid`, `ZJONSSON/node-unzipper` | MIT | Locked build/transitive packages; re-audit on lockfile changes |

Transitive dependencies are audited from the locked `package-lock.json`
packages that are installed in `node_modules`. Next.js' internal compiled
copies are attributed to the Next.js repository rather than counted as separate
npm installs.
MIT, Apache, BSD, ISC, MPL, LGPL, GPL, and AGPL licenses are commercially
usable; preserve notices and satisfy any source-sharing obligations. Licenses
containing non-commercial restrictions, proprietary-only terms, or missing
license information fail the gate. Conditional or field-of-use terms require
separate review and cannot pass by allowlist alone.

`npm run license-inventory` prints the complete installed package/version,
license, and repository inventory. `npm run license-check` validates package
licenses and requires repository metadata for every direct dependency; update
this file for changes to direct or transitive packages. The check reports
copyleft and conditional-use packages separately.

Repository metadata overrides for transitive packages:

| Package | Repository | Note |
|---|---|---|
| `@dotenvx/providers@0.3.13` | `dotenvx/dotenvx` | BSD-3-Clause |
| `@isaacs/nonrecursive-glob-match@1.1.0` | `isaacs/nonrecursive-glob-match` | BlueOak-1.0.0 |
| `client-only@0.0.1` | `vercel/next.js` (`packages/next/src/compiled/client-only`) | Declares MIT; its npm manifest omits repository metadata |
