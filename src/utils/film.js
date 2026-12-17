// Client helpers for the Netlify `film` function and the film columns on
// reelkanakku.movie_entries.

export class LookupLimitError extends Error {}

export async function searchFilms({ title, watchDate, language, quick = false }) {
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
      film_languages: null, imdb_rating: null, omdb_poster_url: null,
      film_match: match === 'none' ? 'none' : null,
    };
  }
  return {
    imdb_id: film.imdbId,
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
  if (!row?.imdb_id && row?.film_match !== 'manual') return null;
  return {
    imdbId: row.imdb_id || null,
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
