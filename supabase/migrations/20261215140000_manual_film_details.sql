-- Allow film details the user types in themselves when OMDb doesn't have the film.
ALTER TABLE reelkanakku.movie_entries
    DROP CONSTRAINT IF EXISTS movie_entries_film_match_check;
ALTER TABLE reelkanakku.movie_entries
    ADD CONSTRAINT movie_entries_film_match_check
    CHECK (film_match IN ('confirmed', 'auto', 'manual', 'none'));
