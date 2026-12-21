// Client helpers for finding film details and the film columns on
// reelkanakku.movie_entries. Wikipedia/Wikidata is tried first (free, no
// daily limit, good for Indian films); OMDb (Netlify `film` function) is the
// backup and supplies the IMDb rating.

import { searchWikiFilms, wikiFilmsByIds, WikiBusyError } from './wiki';

export class LookupLimitError extends Error {}
export { WikiBusyError, wikiFilmsByIds };

const enrichFromOmdb = async (film) => {
  if (!film?.imdbId) return film;
  try {
    const r = await fetch(`/.netlify/functions/film?id=${encodeURIComponent(film.imdbId)}`);
    if (!r.ok) return film;
    const o = (await r.json())?.film;
    if (!o) return film;
    return {
      ...film,
      imdbRating: o.imdbRating ?? film.imdbRating,
      poster: film.poster || o.poster,
      runtimeMinutes: film.runtimeMinutes || o.runtimeMinutes,
      genres: film.genres?.length ? film.genres : o.genres,
      releaseDate: film.releaseDate || o.releaseDate,
    };
  } catch {
    return film;
  }
};

const sameFilm = (a, b) => (a.imdbId && a.imdbId === b.imdbId) || (a.wikidataId && a.wikidataId === b.wikidataId);

// wikiOnly: don't touch OMDb at all (used to re-check films OMDb didn't have).
export async function searchFilms({ title, watchDate, language, quick = false, wikiOnly = false }) {
  let wiki = { candidates: [], confident: false };
  try {
    wiki = await searchWikiFilms({ title, watchDate, language });
  } catch (e) {
    if (wikiOnly) throw e;
  }
  if (wiki.confident) {
    const [best, ...rest] = wiki.candidates;
    return { candidates: [await enrichFromOmdb(best), ...rest], confident: true };
  }
  if (wikiOnly) return wiki;

  let omdb = { candidates: [], confident: false };
  try {
    omdb = await searchOmdb({ title, watchDate, language, quick });
  } catch (e) {
    if (!wiki.candidates.length) throw e;
  }
  const extra = omdb.candidates.filter((o) => !wiki.candidates.some((w) => sameFilm(w, o)));
  if (omdb.confident) {
    return { candidates: [omdb.candidates[0], ...wiki.candidates, ...extra.slice(1)], confident: true };
  }
  return { candidates: [...wiki.candidates, ...extra].slice(0, 6), confident: false };
}

// Fills in the IMDb rating (and anything Wikipedia lacks) for a film the
// user picked by hand.
export const completeFilm = enrichFromOmdb;

async function searchOmdb({ title, watchDate, language, quick = false }) {
  const params = new URLSearchParams({ q: title?.trim() || '' });
  const year = /^\d{4}/.exec(watchDate || '')?.[0];
  if (year) params.set('year', year);
  if (language) params.set('lang', language);
  if (quick) params.set('quick', '1');
  const res = await fetch(`/.netlify/functions/film?${params}`);
  if (res.status === 429) throw new LookupLimitError("OMDb's daily lookup limit is used up. Try again tomorrow.");
  if (res.status === 503) throw new Error('Film lookup is not set up yet (OMDB_API_KEY missing).');
  if (!res.ok) throw new Error('Could not reach the film lookup. Try again.');
  return res.json(); // { candidates, confident }
}

// Columns written with an entry. match: 'confirmed' | 'auto' | 'manual' | 'none'.
// 'manual' = details the user typed in because OMDb doesn't have the film.
export function filmToRow(film, match) {
  if (match === 'manual' && film) {
    return {
      imdb_id: null,
      wikidata_id: null,
      film_title: film.title || null,
      film_year: film.year || null,
      release_date: null,
      runtime_minutes: film.runtimeMinutes || null,
      genres: film.genres?.length ? film.genres : null,
      directors: film.directors?.length ? film.directors : null,
      actors: film.actors?.length ? film.actors : null,
      film_languages: film.languages?.length ? film.languages : null,
      imdb_rating: null,
      omdb_poster_url: null,
      film_match: 'manual',
    };
  }
  if (match === 'none' || !film) {
    return {
      imdb_id: null, film_title: null, film_year: null, release_date: null,
      runtime_minutes: null, genres: null, directors: null, actors: null,
      film_languages: null, imdb_rating: null, omdb_poster_url: null, wikidata_id: null,
      film_match: match === 'none' ? 'none' : null,
    };
  }
  return {
    imdb_id: film.imdbId || null,
    wikidata_id: film.wikidataId || null,
    film_title: film.title,
    film_year: film.year,
    release_date: film.releaseDate,
    runtime_minutes: film.runtimeMinutes,
    genres: film.genres?.length ? film.genres : null,
    directors: film.directors?.length ? film.directors : null,
    actors: film.actors?.length ? film.actors : null,
    film_languages: film.languages?.length ? film.languages : null,
    imdb_rating: film.imdbRating,
    omdb_poster_url: film.poster,
    film_match: match,
  };
}

export function rowToFilm(row) {
  if (!row?.imdb_id && !row?.wikidata_id && row?.film_match !== 'manual') return null;
  return {
    imdbId: row.imdb_id || null,
    wikidataId: row.wikidata_id || null,
    title: row.film_title,
    year: row.film_year,
    releaseDate: row.release_date,
    runtimeMinutes: row.runtime_minutes,
    genres: row.genres || [],
    directors: row.directors || [],
    actors: row.actors || [],
    languages: row.film_languages || [],
    imdbRating: row.imdb_rating != null ? Number(row.imdb_rating) : null,
    poster: row.omdb_poster_url,
  };
}
