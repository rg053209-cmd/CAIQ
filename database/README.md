# CAIQ database

Local development uses SQLite (`caiq.sqlite`, automatically created by `npm run dev` with Node.js 22.13+). The file is intentionally not in the ZIP. All users have independent workspaces keyed by verified Google subject ID.

| Table | Purpose |
| --- | --- |
| workspaces | Versioned JSON financial workspace, one per verified account |
| oauth_flows | Short-lived, single-use OAuth state and PKCE flow records |
| auth_sessions | Hashed session tokens, account identity and expiry |

SQL schema is in migrations/. The local adapter exposes the same prepare/bind/first/run interface as Cloudflare D1. The hosted build copies the schema to dist/drizzle/. Never open real financial data in this prototype. Do not commit or share the database; it is local and unencrypted. The development server binds to loopback by default. Temporary storage can be requested with npm run dev:memory (data resets). Back up demo state only while the server is stopped.
