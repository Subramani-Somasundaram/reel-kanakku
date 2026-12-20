-- Film details can now come from Wikipedia/Wikidata, where a film may have
-- no IMDb id. Keep the Wikidata item id so the match isn't lost.
ALTER TABLE reelkanakku.movie_entries
    ADD COLUMN IF NOT EXISTS wikidata_id TEXT;
