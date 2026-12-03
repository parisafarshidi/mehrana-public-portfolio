-- PostgreSQL production databases may have migration 000 marked as applied
-- even though their pre-existing sessions table lacks user_id. The migrator
-- applies the PostgreSQL repair; fresh SQLite schemas already include it.
SELECT 1;
