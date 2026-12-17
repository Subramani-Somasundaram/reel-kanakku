import { useState, useEffect } from 'react';

const cache = {};

// Poster guesses are also kept in this browser for a week. The CDN cache is
// cleared on every deploy, and without this each History visit after a
// deploy would spend one OMDb lookup per unmatched film.
const STORE = 'rk-poster-guesses';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const readStore = () => {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; }
};
const remember = (k, url) => {
  try {
    const all = readStore();
    all[k] = { url, at: Date.now() };
    localStorage.setItem(STORE, JSON.stringify(all));
  } catch { /* storage full or blocked: in-memory cache still works */ }
};
const recall = (k) => {
  const hit = readStore()[k];
  return hit && Date.now() - hit.at < WEEK ? hit : null;
};
class TryLater extends Error {}


// Guesses a poster by title through the Netlify function (key stays server
// side). Throws TryLater on a used-up limit or outage so nothing is cached.
async function lookupPoster(movieName) {
  const r = await fetch(`/.netlify/functions/poster?t=${encodeURIComponent(movieName)}`);
  if (r.ok) return (await r.json())?.poster || null;
  if (r.status === 400 || r.status === 503) return null;
  throw new TryLater();
}

export function useMoviePoster(movieName) {
  const [poster, setPoster] = useState(null);

  useEffect(() => {
    if (!movieName) return;
    const cacheKey = movieName.toLowerCase().trim();
    if (cache[cacheKey] === undefined) {
      const saved = recall(cacheKey);
      if (saved) cache[cacheKey] = saved.url;
    }
    if (cache[cacheKey] !== undefined) {
      if (cache[cacheKey] instanceof Promise) cache[cacheKey].then(setPoster);
      else setPoster(cache[cacheKey]);
      return;
    }
    // Share one request between cards showing the same film.
    cache[cacheKey] = lookupPoster(movieName)
      .then((url) => {
        cache[cacheKey] = url;
        remember(cacheKey, url);
        return url;
      })
      .catch(() => {
        delete cache[cacheKey]; // limit or outage: try again on a later visit
        return null;
      });
    cache[cacheKey].then(setPoster);
  }, [movieName]);

  return poster;
}
