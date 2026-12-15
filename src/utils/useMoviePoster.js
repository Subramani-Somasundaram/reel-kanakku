import { useState, useEffect } from 'react';

const cache = {};

// Kept only as a fallback until OMDB_API_KEY is set for the Netlify function;
// once it is, remove VITE_OMDB_API_KEY from Netlify so the key is no longer
// shipped to browsers.
const legacyKey = import.meta.env.VITE_OMDB_API_KEY;

async function lookupPoster(movieName) {
  try {
    const r = await fetch(`/.netlify/functions/poster?t=${encodeURIComponent(movieName)}`);
    if (r.ok) return (await r.json())?.poster || null;
    if (r.status !== 503 && r.status !== 404) return null;
  } catch {
    // fall through to the legacy lookup
  }
  if (!legacyKey || legacyKey === 'your-omdb-key-here') return null;
  const data = await fetch(
    `https://www.omdbapi.com/?t=${encodeURIComponent(movieName)}&apikey=${legacyKey}&type=movie`
  ).then((r) => r.json());
  return data?.Response === 'True' && data?.Poster && data.Poster !== 'N/A' ? data.Poster : null;
}

export function useMoviePoster(movieName) {
  const [poster, setPoster] = useState(null);

  useEffect(() => {
    if (!movieName) return;
    const cacheKey = movieName.toLowerCase().trim();
    if (cache[cacheKey] !== undefined) {
      if (cache[cacheKey] instanceof Promise) cache[cacheKey].then(setPoster);
      else setPoster(cache[cacheKey]);
      return;
    }
    // Share one request between cards showing the same film.
    cache[cacheKey] = lookupPoster(movieName)
      .catch(() => null)
      .then((url) => {
        cache[cacheKey] = url;
        return url;
      });
    cache[cacheKey].then(setPoster);
  }, [movieName]);

  return poster;
}
