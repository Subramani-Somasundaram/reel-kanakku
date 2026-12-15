-- Reel Kanakku gets its own Supabase project. This sets up the reelkanakku
-- section the app uses, and keeps the old 2026 public.* copy as an archive.

-- 1) Archive the old copy (106 rows) out of the API's reach, without deleting it.
CREATE SCHEMA IF NOT EXISTS archive_2026;
REVOKE ALL ON SCHEMA archive_2026 FROM PUBLIC, anon, authenticated;
ALTER TABLE IF EXISTS public.movie_entries SET SCHEMA archive_2026;
ALTER TABLE IF EXISTS public.user_profiles SET SCHEMA archive_2026;

-- 2) The reelkanakku section
CREATE SCHEMA IF NOT EXISTS reelkanakku;
GRANT USAGE ON SCHEMA reelkanakku TO anon, authenticated, service_role;

CREATE TABLE reelkanakku.user_profiles (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email text NOT NULL UNIQUE,
    full_name text NOT NULL DEFAULT '',
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE reelkanakku.movie_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES reelkanakku.user_profiles(id) ON DELETE CASCADE,
    movie_name text NOT NULL,
    watch_date text,
    language text,
    theatre text,
    screen_type text,
    screen_number text,
    companions text,
    ticket_count integer DEFAULT 1,
    seat_numbers text,
    is_3d boolean DEFAULT false,
    is_opening_day boolean DEFAULT false,
    is_opening_show boolean DEFAULT false,
    show_time text,
    payment_mode text,
    popcorn_size text DEFAULT 'none',
    cost_popcorn numeric(10,2) DEFAULT 0,
    cost_coke numeric(10,2) DEFAULT 0,
    cost_snacks numeric(10,2) DEFAULT 0,
    cost_vada_paav numeric(10,2) DEFAULT 0,
    cost_nachos numeric(10,2) DEFAULT 0,
    cost_hot_dog numeric(10,2) DEFAULT 0,
    cost_coffee numeric(10,2) DEFAULT 0,
    cost_pressed_juice numeric(10,2) DEFAULT 0,
    cost_water numeric(10,2) DEFAULT 0,
    cost_samosa_chat numeric(10,2) DEFAULT 0,
    cost_puffs numeric(10,2) DEFAULT 0,
    cost_ticket numeric(10,2) DEFAULT 0,
    cost_booking_charges numeric(10,2) DEFAULT 0,
    cost_tax numeric(10,2) DEFAULT 0,
    cost_parking numeric(10,2) DEFAULT 0,
    total_cost numeric(10,2) DEFAULT 0,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    poster_url text,
    city text,
    state text,
    country text,
    imdb_id text,
    film_title text,
    film_year integer,
    release_date date,
    runtime_minutes integer,
    genres text[],
    directors text[],
    actors text[],
    film_languages text[],
    imdb_rating numeric(3,1),
    omdb_poster_url text,
    film_match text CHECK (film_match IN ('confirmed', 'auto', 'none'))
);

CREATE INDEX idx_movie_entries_user_id ON reelkanakku.movie_entries (user_id);
CREATE INDEX idx_movie_entries_imdb_id ON reelkanakku.movie_entries (imdb_id);

ALTER TABLE reelkanakku.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE reelkanakku.movie_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY rk_own_user_profiles ON reelkanakku.user_profiles
FOR ALL TO authenticated
USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY rk_own_movie_entries ON reelkanakku.movie_entries
FOR ALL TO authenticated
USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- Signed-out visitors get nothing; signed-in users only their own rows (RLS).
GRANT SELECT, INSERT, UPDATE, DELETE ON reelkanakku.user_profiles, reelkanakku.movie_entries TO authenticated;
GRANT ALL ON reelkanakku.user_profiles, reelkanakku.movie_entries TO service_role;

-- 3) Every new sign-up gets a Reel Kanakku profile (entries need one).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO reelkanakku.user_profiles (id, email, full_name)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1))
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 4) Delete account: this project belongs to Reel Kanakku alone, so the
--    sign-in itself is removed too (profile and films go with it by cascade).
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
    DELETE FROM auth.users WHERE id = uid;
END;
$$;
REVOKE ALL ON FUNCTION reelkanakku.delete_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION reelkanakku.delete_user() TO authenticated;

-- 5) Poster storage: keep the bucket, tighten it to per-user folders.
UPDATE storage.buckets
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
WHERE id = 'movie-posters';

DROP POLICY IF EXISTS "Allow authenticated updates" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow public read" ON storage.objects;

CREATE POLICY "rk_posters_select_own" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "rk_posters_insert_own" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "rk_posters_update_own" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
WITH CHECK (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "rk_posters_delete_own" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'movie-posters' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

-- 6) Linter fix: pin the search_path of the old timestamp helper.
ALTER FUNCTION public.update_updated_at() SET search_path = '';
