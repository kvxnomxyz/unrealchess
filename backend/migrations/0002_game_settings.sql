ALTER TABLE games ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE games ADD COLUMN clocks_json TEXT;
ALTER TABLE games ADD COLUMN turn_started_at INTEGER;
