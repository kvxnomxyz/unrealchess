-- Regular ELO stays in rating/games/wins/losses/draws. Mod ELO starts from the same placement result.
ALTER TABLE ratings ADD COLUMN mod_rating INTEGER;
ALTER TABLE ratings ADD COLUMN mod_games INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ratings ADD COLUMN mod_wins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ratings ADD COLUMN mod_losses INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ratings ADD COLUMN mod_draws INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matchmaking ADD COLUMN mode TEXT NOT NULL DEFAULT 'standard';
UPDATE ratings SET mod_rating=start_rating;
