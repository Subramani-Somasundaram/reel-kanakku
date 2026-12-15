import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Please check your .env file for VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY');
}

// Reel Kanakku has its own Supabase project; its tables live in the
// `reelkanakku` schema (which must be listed under Data API > Exposed schemas).
// Setting the default schema here means every `.from('movie_entries')` /
// `.from('user_profiles')` call resolves to reelkanakku.*.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  db: {
    schema: 'reelkanakku',
  },
  auth: {
    autoRefreshToken: true,
    persistSession: true,
  }
});
