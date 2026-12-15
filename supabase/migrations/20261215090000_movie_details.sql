-- Film details looked up from OMDb (via the Netlify `film` function) and
-- stored on each entry, so analytics can use genre, runtime, director etc.
-- Additive only: no existing column or row is changed.
-- Run once in the Supabase SQL editor.

ALTER TABLE reelkanakku.movie_entries
    ADD COLUMN IF NOT EXISTS imdb_id         TEXT,
    ADD COLUMN IF NOT EXISTS film_title      TEXT,          -- title as OMDb has it
    ADD COLUMN IF NOT EXISTS film_year       INTEGER,
    ADD COLUMN IF NOT EXISTS release_date    DATE,
    ADD COLUMN IF NOT EXISTS runtime_minutes INTEGER,
    ADD COLUMN IF NOT EXISTS genres          TEXT[],
    ADD COLUMN IF NOT EXISTS directors       TEXT[],
    ADD COLUMN IF NOT EXISTS actors          TEXT[],
    ADD COLUMN IF NOT EXISTS film_languages  TEXT[],
    ADD COLUMN IF NOT EXISTS imdb_rating     NUMERIC(3,1),
    ADD COLUMN IF NOT EXISTS omdb_poster_url TEXT,
    -- 'confirmed' = picked by the user, 'auto' = confident automatic match,
    -- 'none' = no film found (details left empty), NULL = not looked up yet
    ADD COLUMN IF NOT EXISTS film_match      TEXT
        CHECK (film_match IN ('confirmed', 'auto', 'none'));

CREATE INDEX IF NOT EXISTS idx_movie_entries_imdb_id
    ON reelkanakku.movie_entries(imdb_id);
