CREATE TABLE accounts (
 id TEXT PRIMARY KEY, username TEXT NOT NULL, username_key TEXT UNIQUE,
 salt TEXT, password_hash TEXT, guest INTEGER NOT NULL DEFAULT 0,
 avatar_id TEXT, avatar_mime TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
 token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL
);
CREATE INDEX session_account ON sessions(account_id);
CREATE INDEX session_expiry ON sessions(expires_at);
CREATE TABLE limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE games (
 id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE,
 mode TEXT NOT NULL, kind TEXT NOT NULL, white_id TEXT REFERENCES accounts(id),
 black_id TEXT REFERENCES accounts(id), creator_id TEXT NOT NULL REFERENCES accounts(id),
 status TEXT NOT NULL, start_fen TEXT NOT NULL, fen TEXT NOT NULL,
 history TEXT NOT NULL DEFAULT '[]', winner TEXT, reason TEXT,
 revision INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX games_white ON games(white_id, updated_at);
CREATE INDEX games_black ON games(black_id, updated_at);
