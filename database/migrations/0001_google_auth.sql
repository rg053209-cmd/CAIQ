CREATE TABLE IF NOT EXISTS oauth_flows (
 flow_hash TEXT PRIMARY KEY,
 state_hash TEXT NOT NULL,
 verifier TEXT NOT NULL,
 nonce TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_sessions (
 token_hash TEXT PRIMARY KEY,
 subject TEXT NOT NULL,
 email TEXT NOT NULL,
 name TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
