CREATE TABLE ratings (
 account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 rating INTEGER NOT NULL, start_rating INTEGER NOT NULL,
 games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
 losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0,
 placement_json TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE placements (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 slot INTEGER NOT NULL,
 game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 PRIMARY KEY (account_id, slot)
);
CREATE TABLE matchmaking (
 account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 clock TEXT NOT NULL, rating INTEGER NOT NULL,
 joined_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, game_id TEXT
);
CREATE INDEX matchmaking_search ON matchmaking(clock, seen_at);
ALTER TABLE games ADD COLUMN rated INTEGER NOT NULL DEFAULT 0;
ALTER TABLE games ADD COLUMN placement INTEGER;
ALTER TABLE games ADD COLUMN rating_json TEXT;
CREATE INDEX games_rated_active ON games(status, updated_at) WHERE rated=1;
