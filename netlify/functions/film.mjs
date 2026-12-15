// Finds the right film on OMDb for a movie entry, without exposing the key.
//
//   GET /.netlify/functions/film?q=<title>&year=<watch year>&lang=<language>
//       -> { candidates: [Film...], confident: boolean }
//   add &quick=1 (used by the bulk "Match my films" run) to try the exact
//   title in the watch year and the year before first, which costs 1-2 OMDb
//   calls instead of ~7 when it hits. OMDb's free key allows 1,000 a day;
//   when that runs out this returns 429 { error: 'limit' }.
//   GET /.netlify/functions/film?id=<imdbID>
//       -> { film: Film | null }
//
// Matching: search by title, keep films released in the watch year or up to
// two years before, fetch details for the best few, and rank by year,
// language and exact title. Needs OMDB_API_KEY in Netlify.

const OMDB = 'https://www.omdbapi.com/';
class LimitError extends Error {}
// One failed lookup shouldn't sink the rest, but a used-up daily limit must
// reach the app so it doesn't record "not found" for a film it never checked.
const softFail = (e) => {
  if (e instanceof LimitError) throw e;
  return null;
};
const MAX_DETAILS = 3;

const omdb = async (params, key) => {
  const url = new URL(OMDB);
  for (const [k, v] of Object.entries({ ...params, apikey: key })) url.searchParams.set(k, v);
  const res = await fetch(url);
  const body = await res.json();
  if (res.status === 401 && /limit/i.test(body?.Error || '')) throw new LimitError();
  if (/request limit/i.test(body?.Error || '')) throw new LimitError();
  return body;
};

const list = (s) => (s && s !== 'N/A' ? s.split(',').map((x) => x.trim()).filter(Boolean) : []);
const num = (s) => {
  const n = parseInt(String(s ?? '').replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
};
const isoDate = (s) => {
  if (!s || s === 'N/A') return null;
  const d = new Date(`${s} UTC`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Shape stored on the entry; mirrors the reelkanakku.movie_entries columns.
const toFilm = (d) => ({
  imdbId: d.imdbID,
  title: d.Title,
  year: num(d.Year),
  releaseDate: isoDate(d.Released),
  runtimeMinutes: num(d.Runtime),
  genres: list(d.Genre),
  directors: list(d.Director),
  actors: list(d.Actors),
  languages: list(d.Language),
  imdbRating: d.imdbRating && d.imdbRating !== 'N/A' ? Number(d.imdbRating) : null,
  poster: d.Poster && d.Poster !== 'N/A' ? d.Poster : null,
});

const json = (body, status = 200, cache = true) =>
  Response.json(body, {
    status,
    headers: cache
      ? { 'Cache-Control': 'public, max-age=3600', 'Netlify-CDN-Cache-Control': 'public, max-age=86400' }
      : { 'Cache-Control': 'no-store' },
  });

export default async (req) => {
  const key = process.env.OMDB_API_KEY;
  if (!key) return json({ error: 'not_configured' }, 503, false);

  const p = new URL(req.url).searchParams;
  try {
    const id = p.get('id')?.trim();
    if (id) {
      if (!/^tt\d{5,10}$/.test(id)) return json({ film: null }, 400, false);
      const d = await omdb({ i: id, plot: 'short' }, key);
      return json({ film: d?.Response === 'True' ? toFilm(d) : null });
    }

    const q = p.get('q')?.trim();
    if (!q || q.length > 200) return json({ candidates: [], confident: false }, 400, false);
    const watchYear = num(p.get('year'));
    const lang = norm(p.get('lang'));

    // Quick path: exact title in the watch year, then the year before. Only
    // trusted when language and title both agree.
    if (p.get('quick') === '1' && watchYear) {
      for (const y of [watchYear, watchYear - 1]) {
        const d = await omdb({ t: q, type: 'movie', y }, key);
        if (d?.Response !== 'True') continue;
        const film = toFilm(d);
        const langOk = !lang || film.languages.some((l) => norm(l) === lang);
        if (langOk && norm(film.title) === norm(q)) {
          return json({ candidates: [{ ...film, score: 9 }], confident: true });
        }
      }
    }

    // A plain title search only returns OMDb's top 10, so a common word like
    // "Scene" never reaches this year's Tamil film. Also search within the
    // watch year (and the year before) and ask for the exact title.
    const lookups = [omdb({ s: q, type: 'movie' }, key)];
    if (watchYear) {
      lookups.push(
        omdb({ s: q, type: 'movie', y: watchYear }, key),
        omdb({ s: q, type: 'movie', y: watchYear - 1 }, key),
        omdb({ t: q, type: 'movie', y: watchYear }, key),
      );
    }
    const results = await Promise.all(lookups.map((l) => l.catch(softFail)));
    const seen = new Map();
    for (const r of results) {
      if (r?.Response !== 'True') continue;
      const list = r.Search || [{ imdbID: r.imdbID, Title: r.Title, Year: r.Year }];
      for (const h of list) if (h?.imdbID && !seen.has(h.imdbID)) seen.set(h.imdbID, h);
    }
    let hits = [...seen.values()];

    // Pre-rank on what the search already tells us, to limit detail calls.
    const yearScore = (y) => {
      if (!watchYear || !y) return 0;
      const gap = watchYear - y;
      if (gap === 0) return 4;
      if (gap === 1) return 3;
      if (gap === 2) return 1;
      if (gap < 0) return -4; // released after it was watched: impossible
      return -1 - Math.min(gap, 10) * 0.2; // older films: re-releases are possible
    };
    hits = hits
      .map((h) => ({ h, pre: yearScore(num(h.Year)) + (norm(h.Title) === norm(q) ? 2 : 0) }))
      .sort((a, b) => b.pre - a.pre)
      .slice(0, MAX_DETAILS);

    const details = await Promise.all(hits.map(({ h }) => omdb({ i: h.imdbID }, key).catch(softFail)));
    const candidates = details
      .filter((d) => d?.Response === 'True')
      .map((d) => {
        const film = toFilm(d);
        let score = yearScore(film.year) + (norm(film.title) === norm(q) ? 2 : 0);
        if (lang) score += film.languages.some((l) => norm(l) === lang) ? 3 : -2;
        return { ...film, score };
      })
      .sort((a, b) => b.score - a.score);

    // Confident: the best match fits year, language and title, and clearly
    // beats the next one. Otherwise the app asks the user to pick.
    const [best, next] = candidates;
    const confident = Boolean(best && best.score >= 8 && (!next || best.score - next.score >= 3));
    return json({ candidates, confident });
  } catch (e) {
    if (e instanceof LimitError) return json({ error: 'limit' }, 429, false);
    return json({ error: 'lookup_failed' }, 502, false);
  }
};
