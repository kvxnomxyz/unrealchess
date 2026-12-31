ALTER TABLE accounts ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN banned_at INTEGER;
CREATE TABLE reports (
 game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 score INTEGER NOT NULL DEFAULT 0,
 signals_json TEXT NOT NULL DEFAULT '[]',
 player_reported INTEGER NOT NULL DEFAULT 0,
 engine_json TEXT,
 status TEXT NOT NULL DEFAULT 'open',
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 PRIMARY KEY (game_id, account_id)
);
CREATE INDEX reports_status ON reports(status, updated_at);
CREATE INDEX reports_account ON reports(account_id);
