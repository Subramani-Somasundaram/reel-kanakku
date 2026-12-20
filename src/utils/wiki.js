// Film details from Wikidata, with the poster from English Wikipedia.
//
// Runs in the user's browser on purpose: Wikimedia rate-limits anonymous API
// traffic per IP, so shared server IPs (Netlify functions) get blocked fast,
// while each user's own connection has its own allowance. No key, no cost.
//
// Wikidata gives runtime (P2047), directors (P57), cast (P161), genres (P136),
// release date (P577), original language (P364) and the IMDb id (P345).

const WD = 'https://www.wikidata.org/w/api.php';
const WP = 'https://en.wikipedia.org/w/api.php';
const HEADERS = { 'Api-User-Agent': 'ReelKanakku/1.0 (https://reelkanakku.netlify.app)' };
const FILM = 'Q11424'; // instance of: film
const MAX_CANDIDATES = 4;

export class WikiBusyError extends Error {}

const get = async (base, params) => {
  const url = new URL(base);
  for (const [k, v] of Object.entries({ ...params, format: 'json', origin: '*' })) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: HEADERS });
  if (res.status === 429) throw new WikiBusyError('Wikipedia is busy. Wait a minute and try again.');
  if (!res.ok) throw new Error('Could not reach Wikipedia.');
  return res.json();
};

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ids = (claims, p, limit = 99) =>
  (claims?.[p] || []).map((c) => c?.mainsnak?.datavalue?.value?.id).filter(Boolean).slice(0, limit);

// Wikidata genre labels ("action thriller film") -> the genre names the
// rest of the app uses, so Wikipedia and OMDb films group together.
const GENRE_WORDS = [
  [/action|masala|superhero/, 'Action'], [/adventure/, 'Adventure'], [/animat/, 'Animation'],
  [/biograph|biopic/, 'Biography'], [/comedy/, 'Comedy'], [/crime|gangster|heist|neo-noir/, 'Crime'],
  [/documentary/, 'Documentary'], [/drama/, 'Drama'], [/family|children/, 'Family'],
  [/fantasy/, 'Fantasy'], [/histor|period/, 'History'], [/horror/, 'Horror'],
  [/musical/, 'Musical'], [/music film/, 'Music'], [/mystery/, 'Mystery'], [/romance|romantic/, 'Romance'],
  [/science fiction|sci-fi/, 'Sci-Fi'], [/sport/, 'Sport'], [/thriller/, 'Thriller'],
  [/war film/, 'War'], [/western/, 'Western'],
];
const toGenres = (labels) => {
  const out = new Set();
  for (const l of labels) for (const [re, g] of GENRE_WORDS) if (re.test(l.toLowerCase())) out.add(g);
  return [...out];
};

const yearScore = (watchYear, y) => {
  if (!watchYear || !y) return 0;
  const gap = watchYear - y;
  if (gap === 0) return 4;
  if (gap === 1) return 3;
  if (gap === 2) return 1;
  if (gap < 0) return -4;
  return -1 - Math.min(gap, 10) * 0.2;
};

const posters = async (titles) => {
  if (!titles.length) return {};
  try {
    // pilicense=any: film posters on Wikipedia are non-free (fair use), so
    // the default (free images only) would skip them.
    const d = await get(WP, {
      action: 'query', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '500',
      pilicense: 'any', redirects: '1', titles: titles.join('|'),
    });
    const byTitle = {};
    const alias = {};
    for (const r of [...(d.query?.normalized || []), ...(d.query?.redirects || [])]) alias[r.to] = r.from;
    for (const p of Object.values(d.query?.pages || {})) {
      if (!p.thumbnail?.source) continue;
      byTitle[p.title] = p.thumbnail.source;
      if (alias[p.title]) byTitle[alias[p.title]] = p.thumbnail.source;
    }
    return byTitle;
  } catch (e) {
    if (e instanceof WikiBusyError) throw e;
    return {}; // details without a poster are still useful
  }
};

export async function searchWikiFilms({ title, watchDate, language }) {
  const q = title?.trim();
  if (!q) return { candidates: [], confident: false };
  const watchYear = parseInt(/^\d{4}/.exec(watchDate || '')?.[0], 10) || null;

  const s = await get(WD, {
    action: 'query', list: 'search', srlimit: '10',
    srsearch: `${q} haswbstatement:P31=${FILM}`,
  });
  const qids = (s.query?.search || []).map((r) => r.title).filter((t) => /^Q\d+$/.test(t));
  if (!qids.length) return { candidates: [], confident: false };

  const ents = (await get(WD, {
    action: 'wbgetentities', ids: qids.join('|'), props: 'labels|claims|sitelinks',
    languages: 'en', sitefilter: 'enwiki',
  })).entities || {};

  // Pre-rank on title and year before spending calls on names and posters.
  const ranked = qids
    .map((id) => ents[id])
    .filter(Boolean)
    .map((e) => {
      const name = e.labels?.en?.value || '';
      const date = e.claims?.P577?.map((c) => c?.mainsnak?.datavalue?.value?.time).filter(Boolean).sort()[0];
      const year = date ? parseInt(date.slice(1, 5), 10) : null;
      return { e, name, year, date, pre: yearScore(watchYear, year) + (norm(name) === norm(q) ? 2 : 0) };
    })
    .sort((a, b) => b.pre - a.pre)
    .slice(0, MAX_CANDIDATES);

  const refs = new Set();
  for (const { e } of ranked) {
    for (const id of [...ids(e.claims, 'P57', 3), ...ids(e.claims, 'P161', 5), ...ids(e.claims, 'P136'), ...ids(e.claims, 'P364')]) refs.add(id);
  }
  const labels = {};
  if (refs.size) {
    const r = await get(WD, { action: 'wbgetentities', ids: [...refs].slice(0, 50).join('|'), props: 'labels', languages: 'en' });
    for (const [id, v] of Object.entries(r.entities || {})) labels[id] = v.labels?.en?.value;
  }
  const label = (id) => labels[id];

  const enTitles = ranked.map(({ e }) => e.sitelinks?.enwiki?.title).filter(Boolean);
  const pics = await posters(enTitles);
  const lang = norm(language);

  const candidates = ranked
    .map(({ e, name, year, date }) => {
      const languages = ids(e.claims, 'P364').map(label).filter(Boolean).map((l) => l.replace(/ language$/i, ''));
      const runtime = e.claims?.P2047?.[0]?.mainsnak?.datavalue?.value?.amount;
      const enTitle = e.sitelinks?.enwiki?.title || null;
      const film = {
        imdbId: e.claims?.P345?.[0]?.mainsnak?.datavalue?.value || null,
        wikidataId: e.id,
        wikiTitle: enTitle,
        title: name,
        year,
        releaseDate: date && /^\+\d{4}-\d{2}-\d{2}/.test(date) && !date.includes('-00') ? date.slice(1, 11) : null,
        runtimeMinutes: runtime ? Math.round(Number(runtime)) || null : null,
        genres: toGenres(ids(e.claims, 'P136').map(label).filter(Boolean)),
        directors: ids(e.claims, 'P57', 3).map(label).filter(Boolean),
        actors: ids(e.claims, 'P161', 5).map(label).filter(Boolean),
        languages,
        imdbRating: null,
        poster: (enTitle && pics[enTitle]) || null,
        source: 'wikipedia',
      };
      let score = yearScore(watchYear, year) + (norm(name) === norm(q) ? 2 : 0);
      if (lang) score += languages.some((l) => norm(l) === lang) ? 3 : languages.length ? -2 : 0;
      return { ...film, score };
    })
    .sort((a, b) => b.score - a.score);

  const [best, next] = candidates;
  const confident = Boolean(best && best.score >= 8 && (!next || best.score - next.score >= 3));
  return { candidates, confident };
}
