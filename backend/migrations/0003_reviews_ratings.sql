CREATE TABLE game_reviews (
 game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL,
 review_json TEXT NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY (game_id, account_id)
);
CREATE TABLE external_ratings (
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 provider TEXT NOT NULL,
 username TEXT NOT NULL,
 data_json TEXT NOT NULL,
 imported_at INTEGER NOT NULL,
 PRIMARY KEY (account_id, provider)
);
