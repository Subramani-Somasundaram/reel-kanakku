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

// --- Reading the Wikipedia article itself ---------------------------------
// New films often have a full infobox on Wikipedia days before anyone adds
// the runtime or release date to Wikidata, so the article fills the gaps.

// Body of {{Infobox film ...}}, matching nested {{ }} pairs.
const infobox = (text) => {
  const start = text.search(/\{\{\s*Infobox film/i);
  if (start < 0) return '';
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
    else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (!depth) return text.slice(start, i + 1); }
  }
  return text.slice(start);
};

const stripMarkup = (s) => String(s || '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<ref[^>]*\/>/gi, '')
  .replace(/<ref[\s\S]*?<\/ref>/gi, '')
  .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/'{2,}/g, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

// One infobox field's raw value ("| runtime = 135 minutes").
const field = (box, name) => {
  const m = new RegExp(`\\n\\s*\\|\\s*${name}\\s*=([\\s\\S]*?)(?=\\n\\s*\\|\\s*[a-z_ ]+\\s*=|\\n\\}\\}|$)`, 'i').exec(box);
  return m ? m[1].trim() : '';
};

// A list field (Plainlist, ubl, <br />, bullets) as plain names.
const names = (raw, limit) => {
  if (!raw) return [];
  const s = raw
    .replace(/\{\{\s*(?:plain ?list|unbulleted list|ubl|flatlist)\s*\|?/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\}\}/g, '')
    .replace(/\|/g, '\n')
    .replace(/^\s*\*/gm, '\n');
  return s.split('\n').map(stripMarkup).filter((x) => x && !/^[a-z_ ]+=/.test(x)).slice(0, limit);
};

const fromArticle = (text) => {
  if (!text) return {};
  const box = infobox(text);
  const out = {};
  const rt = /(\d{2,3})\s*(?:min|minutes)/i.exec(stripMarkup(field(box, 'runtime')));
  if (rt) out.runtimeMinutes = parseInt(rt[1], 10);
  const rel = field(box, 'released');
  const fd = /\{\{\s*film date\s*\|\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})/i.exec(rel);
  if (fd) {
    out.year = parseInt(fd[1], 10);
    out.releaseDate = `${fd[1]}-${fd[2].padStart(2, '0')}-${fd[3].padStart(2, '0')}`;
  } else {
    const y = /\b(19|20)\d{2}\b/.exec(stripMarkup(rel));
    if (y) out.year = parseInt(y[0], 10);
  }
  const dirs = names(field(box, 'director'), 3);
  if (dirs.length) out.directors = dirs;
  const cast = names(field(box, 'starring'), 5);
  if (cast.length) out.actors = cast;
  const langs = names(field(box, 'language'), 3).map((l) => l.replace(/ language$/i, ''));
  if (langs.length) out.languages = langs;
  const name = stripMarkup(field(box, 'name'));
  if (name) out.title = name;

  // Lead sentence: "is a 2026 Indian Tamil-language zombie comedy film".
  const body = box ? text.slice(text.indexOf(box) + box.length) : text;
  const lead = /\bis an? ([^.]{0,200}?\bfilm)\b/i.exec(stripMarkup(body.replace(/\{\{[^{}]*\}\}/g, '')));
  if (lead) {
    const g = toGenres([lead[1].replace(/[\w-]+-language/gi, '')]);
    if (g.length) out.genres = g;
    if (!out.year) { const y = /\b(19|20)\d{2}\b/.exec(lead[1]); if (y) out.year = parseInt(y[0], 10); }
    if (!out.languages) { const l = /([A-Z][a-z]+)-language/.exec(lead[1]); if (l) out.languages = [l[1]]; }
  }
  return out;
};

// Poster + article details for several Wikipedia pages in one call.
const articles = async (titles) => {
  if (!titles.length) return {};
  try {
    // pilicense=any: film posters on Wikipedia are non-free (fair use), so
    // the default (free images only) would skip them.
    const d = await get(WP, {
      action: 'query', prop: 'pageimages|revisions', piprop: 'thumbnail', pithumbsize: '500',
      pilicense: 'any', rvprop: 'content', rvslots: 'main', redirects: '1', titles: titles.join('|'),
    });
    const byTitle = {};
    const alias = {};
    for (const r of [...(d.query?.normalized || []), ...(d.query?.redirects || [])]) alias[r.to] = r.from;
    for (const p of Object.values(d.query?.pages || {})) {
      const slot = p.revisions?.[0]?.slots?.main;
      const text = slot?.['*'] ?? slot?.content ?? p.revisions?.[0]?.['*'] ?? '';
      let article = {};
      try { article = fromArticle(text); } catch { article = {}; }
      const info = { poster: p.thumbnail?.source || null, article };
      byTitle[p.title] = info;
      if (alias[p.title]) byTitle[alias[p.title]] = info;
    }
    return byTitle;
  } catch (e) {
    if (e instanceof WikiBusyError) throw e;
    return {}; // Wikidata details without the article are still useful
  }
};

const has = (v) => (Array.isArray(v) ? v.length > 0 : v != null && v !== '');
const pick = (a, b) => (has(a) ? a : has(b) ? b : Array.isArray(a) || Array.isArray(b) ? [] : null);

const wdDate = (e) => e.claims?.P577?.map((c) => c?.mainsnak?.datavalue?.value?.time).filter(Boolean).sort()[0];

// Wikidata entities -> app film objects, with labels for people/genres and
// the Wikipedia article (poster, infobox) fetched in as few calls as possible.
async function toFilms(entities) {
  const refs = new Set();
  for (const e of entities) {
    for (const id of [...ids(e.claims, 'P57', 3), ...ids(e.claims, 'P161', 5), ...ids(e.claims, 'P136'), ...ids(e.claims, 'P364')]) refs.add(id);
  }
  const labels = {};
  const all = [...refs];
  for (let i = 0; i < all.length; i += 50) {
    const r = await get(WD, { action: 'wbgetentities', ids: all.slice(i, i + 50).join('|'), props: 'labels', languages: 'en' });
    for (const [id, v] of Object.entries(r.entities || {})) labels[id] = v.labels?.en?.value;
  }
  const label = (id) => labels[id];

  const pages = await articles(entities.map((e) => e.sitelinks?.enwiki?.title).filter(Boolean));

  return entities.map((e) => {
    const enTitle = e.sitelinks?.enwiki?.title || null;
    const art = (enTitle && pages[enTitle]?.article) || {};
    const date = wdDate(e);
    const year = date ? parseInt(date.slice(1, 5), 10) : null;
    const runtime = e.claims?.P2047?.[0]?.mainsnak?.datavalue?.value?.amount;
    const wdRelease = date && /^\+\d{4}-\d{2}-\d{2}/.test(date) && !date.includes('-00') ? date.slice(1, 11) : null;
    return {
      imdbId: e.claims?.P345?.[0]?.mainsnak?.datavalue?.value || null,
      wikidataId: e.id,
      wikiTitle: enTitle,
      title: e.labels?.en?.value || art.title || (enTitle ? enTitle.replace(/\s*\([^)]*\)\s*$/, '') : ''),
      year: pick(year, art.year),
      releaseDate: pick(wdRelease, art.releaseDate),
      runtimeMinutes: pick(runtime ? Math.round(Number(runtime)) || null : null, art.runtimeMinutes),
      genres: pick(toGenres(ids(e.claims, 'P136').map(label).filter(Boolean)), art.genres),
      directors: pick(ids(e.claims, 'P57', 3).map(label).filter(Boolean), art.directors),
      // The article's "Starring" is the billed lead cast, in billing order.
      // Wikidata's cast list is unordered and includes cameos, so it's only
      // the fallback.
      actors: pick(art.actors, ids(e.claims, 'P161', 5).map(label).filter(Boolean)),
      languages: pick(ids(e.claims, 'P364').map(label).filter(Boolean).map((l) => l.replace(/ language$/i, '')), art.languages),
      imdbRating: null,
      poster: (enTitle && pages[enTitle]?.poster) || null,
      source: 'wikipedia',
    };
  });
}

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

  // Pre-rank on title and year before spending calls on names and articles.
  const ranked = qids
    .map((id) => ents[id])
    .filter(Boolean)
    .map((e) => {
      const date = wdDate(e);
      const year = date ? parseInt(date.slice(1, 5), 10) : null;
      const name = e.labels?.en?.value || e.sitelinks?.enwiki?.title?.replace(/\s*\([^)]*\)\s*$/, '') || '';
      return { e, pre: yearScore(watchYear, year) + (norm(name) === norm(q) ? 2 : 0) };
    })
    .sort((a, b) => b.pre - a.pre)
    .slice(0, MAX_CANDIDATES)
    .map(({ e }) => e);

  const lang = norm(language);
  const candidates = (await toFilms(ranked))
    .map((film) => {
      let score = yearScore(watchYear, film.year) + (norm(film.title) === norm(q) ? 2 : 0);
      if (lang) score += film.languages.some((l) => norm(l) === lang) ? 3 : film.languages.length ? -2 : 0;
      return { ...film, score };
    })
    .sort((a, b) => b.score - a.score);

  const [best, next] = candidates;
  const confident = Boolean(best && best.score >= 8 && (!next || best.score - next.score >= 3));
  return { candidates, confident };
}

// Exact lookup for films already matched: by Wikidata id, or by IMDb id via
// Wikidata's P345. Up to 10 films per batch, a handful of calls in total.
// Returns { [imdbId or wikidataId]: film } for the ones Wikipedia has.
export async function wikiFilmsByIds(list) {
  const qids = list.map((f) => f.wikidataId).filter(Boolean);
  const imdbs = list.filter((f) => !f.wikidataId && f.imdbId).map((f) => f.imdbId);
  if (imdbs.length) {
    const s = await get(WD, {
      action: 'query', list: 'search', srlimit: '30',
      srsearch: `haswbstatement:${imdbs.map((t) => `P345=${t}`).join('|')}`,
    });
    for (const r of s.query?.search || []) if (/^Q\d+$/.test(r.title)) qids.push(r.title);
  }
  if (!qids.length) return {};
  const ents = Object.values((await get(WD, {
    action: 'wbgetentities', ids: [...new Set(qids)].slice(0, 50).join('|'), props: 'labels|claims|sitelinks',
    languages: 'en', sitefilter: 'enwiki',
  })).entities || {}).filter((e) => e?.claims);

  const films = await toFilms(ents);
  const out = {};
  films.forEach((film, i) => {
    const e = ents[i];
    out[e.id] = film;
    for (const c of e.claims?.P345 || []) {
      const v = c?.mainsnak?.datavalue?.value;
      if (v && imdbs.includes(v)) out[v] = { ...film, imdbId: v };
    }
  });
  return out;
}
