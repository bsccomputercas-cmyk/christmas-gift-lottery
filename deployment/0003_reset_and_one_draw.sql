-- Reset all previous lottery draws/results while preserving registered participants and numbers.
DELETE FROM draws;
UPDATE numbers SET is_assigned=0;

-- Restore the one-draw-per-participant rule and keep each number unique.
CREATE TABLE draws_new (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 participant_id INTEGER NOT NULL UNIQUE REFERENCES participants(id),
 number_id INTEGER NOT NULL UNIQUE REFERENCES numbers(id),
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
DROP TABLE draws;
ALTER TABLE draws_new RENAME TO draws;
CREATE INDEX IF NOT EXISTS idx_draws_created_at ON draws(created_at);
