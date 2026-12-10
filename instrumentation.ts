// Error reporting is intentionally local in the Cloudflare build: unexpected
// errors are written to the Worker log by lib/observability.ts. The optional
// upstream Sentry SDK is not bundled because one transitive package carries
// field-of-use terms (FSL) that are unsuitable for unrestricted downstream
// commercial use.
export async function register() {}

export async function onRequestError() {}
