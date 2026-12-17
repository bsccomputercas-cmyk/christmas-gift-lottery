-- Allow a registered participant to make multiple draws while keeping each number unique.
-- Copy all existing allocations before replacing the old table.
CREATE TABLE draws_new (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 participant_id INTEGER NOT NULL REFERENCES participants(id),
 number_id INTEGER NOT NULL UNIQUE REFERENCES numbers(id),
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO draws_new(id,participant_id,number_id,created_at)
SELECT id,participant_id,number_id,created_at FROM draws;
DROP TABLE draws;
ALTER TABLE draws_new RENAME TO draws;
CREATE INDEX IF NOT EXISTS idx_draws_created_at ON draws(created_at);
CREATE INDEX IF NOT EXISTS idx_draws_participant_id ON draws(participant_id);
