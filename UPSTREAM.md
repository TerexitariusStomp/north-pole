# Upstream provenance

North Pole is a fork of `flylabs-ai/wegrocery`.

- Upstream repository: https://github.com/flylabs-ai/wegrocery
- Pinned upstream commit: `b59b005f6609312eeaabea6e65b7f00e494e36fb`
- Upstream license: MIT (`LICENSE`)
- Fork branch: `north-pole`

The upstream remote is intentionally named `upstream`. Compare local changes with:

```sh
git diff b59b005f6609312eeaabea6e65b7f00e494e36fb
```

The authored-source budget is enforced by `scripts/oss-gates.mjs budget`.
Only lines written in this fork count; unchanged upstream lines, dependencies,
lockfiles, generated output, and binary assets do not.
