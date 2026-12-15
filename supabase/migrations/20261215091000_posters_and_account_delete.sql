-- 1) Storage bucket for custom posters. The live project had none, so poster
--    uploads could not work. Files live under <user id>/<entry id>.<ext>;
--    anyone can view a poster, only its owner can add, replace or remove it.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('movie-posters', 'movie-posters', true, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO NOTHING;

-- Owners can list their own folder (needed so Delete account can find and
-- remove their poster files; public URLs work without this).
DROP POLICY IF EXISTS "rk_posters_select_own" ON storage.objects;
CREATE POLICY "rk_posters_select_own" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "rk_posters_insert_own" ON storage.objects;
CREATE POLICY "rk_posters_insert_own" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "rk_posters_update_own" ON storage.objects;
CREATE POLICY "rk_posters_update_own" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = auth.uid()::text)
WITH CHECK (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "rk_posters_delete_own" ON storage.objects;
CREATE POLICY "rk_posters_delete_own" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = auth.uid()::text);

-- 2) "Delete account" called reelkanakku.delete_user(), which did not exist.
--    This project's sign-in is shared with Payanam, so this deletes only the
--    user's Reel Kanakku data and leaves the sign-in itself alone.
CREATE OR REPLACE FUNCTION reelkanakku.delete_user()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    uid uuid := auth.uid();
BEGIN
    IF uid IS NULL THEN
        RAISE EXCEPTION 'Not signed in';
    END IF;
    DELETE FROM reelkanakku.movie_entries WHERE user_id = uid;
    DELETE FROM reelkanakku.user_profiles WHERE id = uid;
    -- Poster files are removed by the app through the Storage API first
    -- (Supabase does not allow deleting storage objects from SQL).
END;
$$;

REVOKE ALL ON FUNCTION reelkanakku.delete_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION reelkanakku.delete_user() TO authenticated;
