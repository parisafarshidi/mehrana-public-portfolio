-- Ensure both fresh SQLite and legacy PostgreSQL session tables can create a
-- family login session without omitting a required role value.
ALTER TABLE sessions ADD COLUMN role TEXT NOT NULL DEFAULT 'family';
