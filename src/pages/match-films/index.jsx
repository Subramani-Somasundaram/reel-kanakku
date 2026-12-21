import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import TopNavigation from 'components/ui/TopNavigation';
import Icon from 'components/AppIcon';
import { supabase } from 'lib/supabase';
import { useAuth } from 'contexts/AuthContext';
import { searchFilms, completeFilm, filmToRow, rowToFilm, wikiFilmsByIds, LookupLimitError, WikiBusyError } from 'utils/film';
import { ManualFilmForm, Thumb, meta } from 'pages/add-movie-entry/components/FilmMatchPicker';

// Bulk film matching for entries that were added before film matching
// existed. Entries are grouped by title + language so a rewatch costs one
// lookup. Confident matches are saved straight away; unsure ones wait here
// for the user to pick, with their candidates kept in this browser so a
// review doesn't spend OMDb lookups again.

const REVIEW_KEY = (uid) => `rk-match-review-${uid}`;
const REFRESH_KEY = (uid) => `rk-wiki-refreshed-${uid}`;
const REFRESH_BATCH = 10;
const CONCURRENCY = 1; // one film at a time keeps Wikipedia's per-user limit happy
const GAP_MS = 400;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const groupKey = (e) => `${(e.movie_name || '').trim().toLowerCase()}|${(e.language || '').toLowerCase()}`;

const caption = { fontFamily: 'var(--font-caption)', color: 'var(--color-text-secondary)' };
const card = { background: 'var(--color-card)', border: '1px solid var(--color-border)' };
const primaryBtn = { fontFamily: 'var(--font-caption)', background: 'var(--color-primary)', color: 'var(--color-primary-foreground)' };
const ghostBtn = { ...caption, border: '1px solid var(--color-border)' };

const loadReview = (uid) => {
  try { return JSON.parse(localStorage.getItem(REVIEW_KEY(uid)) || '{}'); } catch { return {}; }
};
const loadRefreshed = (uid) => {
  try { return new Set(JSON.parse(localStorage.getItem(REFRESH_KEY(uid)) || '[]')); } catch { return new Set(); }
};

// Wikipedia's value where it has one, otherwise what the entry already had.
const FIELDS = ['title', 'year', 'releaseDate', 'runtimeMinutes', 'genres', 'directors', 'actors', 'languages', 'poster', 'imdbId', 'wikidataId'];
const filled = (v) => (Array.isArray(v) ? v.length > 0 : v != null && v !== '');
const mergeFilm = (oldFilm, wiki) => {
  const out = { ...oldFilm };
  for (const f of FIELDS) if (filled(wiki[f])) out[f] = wiki[f];
  return out;
};

const MatchFilms = () => {
  const { user } = useAuth();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [review, setReview] = useState({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, matched: 0, unsure: 0, notFound: 0 });
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState(null);
  const stopRef = useRef(false);
  const [refreshed, setRefreshed] = useState(new Set());
  const [refresh, setRefresh] = useState(null); // { done, total, updated, kept } while running

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('movie_entries')
      .select('id, movie_name, language, watch_date, film_match, imdb_id, wikidata_id, film_title, film_year, release_date, runtime_minutes, genres, directors, actors, film_languages, imdb_rating, omdb_poster_url')
      .eq('user_id', user.id)
      .order('watch_date', { ascending: true });
    if (error) setMessage(error.message);
    setEntries(data || []);
    setReview(loadReview(user.id));
    setRefreshed(loadRefreshed(user.id));
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const saveReview = (next) => {
    setReview(next);
    try { localStorage.setItem(REVIEW_KEY(user.id), JSON.stringify(next)); } catch { /* storage full: review still works this session */ }
  };

  // Unmatched entries grouped by film; the earliest watch is closest to release.
  const groupBy = (want) => {
    const map = new Map();
    for (const e of entries) {
      if ((e.film_match || null) !== want) continue;
      const k = groupKey(e);
      if (!map.has(k)) map.set(k, { key: k, title: e.movie_name?.trim(), language: e.language, watchDate: e.watch_date, ids: [] });
      map.get(k).ids.push(e.id);
    }
    return [...map.values()];
  };
  const groups = useMemo(() => groupBy(null), [entries]); // eslint-disable-line react-hooks/exhaustive-deps
  const notFound = useMemo(() => groupBy('none'), [entries]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showNotFound, setShowNotFound] = useState(false);

  const toReview = [...groups, ...notFound].filter((g) => review[g.key]);
  const notFoundLeft = notFound.filter((g) => !review[g.key]);
  const toLookUp = groups.filter((g) => !review[g.key]);
  const total = entries.length;
  const withDetails = entries.filter((e) => ['auto', 'confirmed', 'manual'].includes(e.film_match)).length;

  const writeGroup = async (g, film, match) => {
    const { error } = await supabase.from('movie_entries').update(filmToRow(film, match)).in('id', g.ids).eq('user_id', user.id);
    if (error) throw error;
    setEntries((list) => list.map((e) => (g.ids.includes(e.id) ? { ...e, film_match: match } : e)));
  };

  // wikiOnly: re-check films OMDb didn't have, using Wikipedia only (no OMDb
  // lookups spent); a miss leaves the film as it was.
  const run = async (list = toLookUp, { wikiOnly = false } = {}) => {
    stopRef.current = false;
    setRunning(true);
    setMessage('');
    const queue = [...list];
    const stats = { done: 0, total: queue.length, matched: 0, unsure: 0, notFound: 0 };
    setProgress({ ...stats });
    let nextReview = { ...review };
    let limitHit = false;

    const worker = async () => {
      while (queue.length && !stopRef.current && !limitHit) {
        const g = queue.shift();
        const lookup = () => searchFilms({ title: g.title, watchDate: g.watchDate, language: g.language, quick: true, wikiOnly });
        try {
          let result;
          try {
            result = await lookup();
          } catch (e) {
            if (!(e instanceof WikiBusyError)) throw e;
            setMessage('Wikipedia asked us to slow down. Waiting 30 seconds…');
            await sleep(30000);
            result = await lookup();
            setMessage('');
          }
          const { candidates = [], confident } = result;
          if (confident && candidates[0]) {
            await writeGroup(g, candidates[0], 'auto');
            stats.matched += 1;
          } else if (candidates.length === 0) {
            if (!wikiOnly) await writeGroup(g, null, 'none');
            stats.notFound += 1;
          } else {
            nextReview = { ...nextReview, [g.key]: candidates };
            stats.unsure += 1;
          }
        } catch (e) {
          if (e instanceof LookupLimitError || e instanceof WikiBusyError) { limitHit = true; setMessage(e.message); break; }
          setMessage(`Skipped “${g.title}”: ${e.message}`);
        }
        stats.done += 1;
        setProgress({ ...stats });
        await sleep(GAP_MS);
      }
    };

    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    saveReview(nextReview);
    setRunning(false);
    if (!limitHit && !stopRef.current) setMessage('');
  };

  const choose = async (g, film, match) => {
    try {
      if (match === 'confirmed' && film?.imdbRating == null) film = await completeFilm(film);
      await writeGroup(g, film, match);
      const next = { ...review };
      delete next[g.key];
      saveReview(next);
      setEditing(null);
    } catch (e) {
      setMessage(e.message);
    }
  };

  // Films matched through OMDb or picked by hand: re-read their details from
  // Wikipedia by their exact id (no guessing), keeping the IMDb rating.
  const matchedGroups = useMemo(() => {
    const map = new Map();
    for (const e of entries) {
      if (!['auto', 'confirmed'].includes(e.film_match)) continue;
      const k = e.wikidata_id || e.imdb_id;
      if (!k) continue;
      if (!map.has(k)) map.set(k, { key: k, row: e, ids: [] });
      map.get(k).ids.push(e.id);
    }
    return [...map.values()];
  }, [entries]);
  const toRefresh = matchedGroups.filter((g) => !refreshed.has(g.key));

  const runRefresh = async (all = false) => {
    stopRef.current = false;
    setMessage('');
    const done = all ? new Set() : new Set(refreshed);
    const queue = matchedGroups.filter((g) => !done.has(g.key));
    const stats = { done: 0, total: queue.length, updated: 0, kept: 0 };
    setRefresh({ ...stats });
    const save = () => {
      setRefreshed(new Set(done));
      try { localStorage.setItem(REFRESH_KEY(user.id), JSON.stringify([...done])); } catch { /* fine */ }
    };
    while (queue.length && !stopRef.current) {
      const batch = queue.splice(0, REFRESH_BATCH);
      const want = batch.map((g) => ({ imdbId: g.row.imdb_id, wikidataId: g.row.wikidata_id }));
      let found;
      try {
        try {
          found = await wikiFilmsByIds(want);
        } catch (e) {
          if (!(e instanceof WikiBusyError)) throw e;
          setMessage('Wikipedia asked us to slow down. Waiting 30 seconds…');
          await sleep(30000);
          found = await wikiFilmsByIds(want);
          setMessage('');
        }
      } catch (e) {
        setMessage(e instanceof WikiBusyError ? 'Wikipedia is busy. Wait a few minutes, then press Continue.' : e.message);
        break;
      }
      for (const g of batch) {
        const wiki = found[g.row.wikidata_id] || found[g.row.imdb_id];
        if (wiki) {
          const film = mergeFilm(rowToFilm(g.row), wiki);
          const { error } = await supabase
            .from('movie_entries')
            .update(filmToRow(film, g.row.film_match))
            .in('id', g.ids)
            .eq('user_id', user.id);
          if (error) { setMessage(error.message); stopRef.current = true; break; }
          stats.updated += 1;
        } else {
          stats.kept += 1;
        }
        done.add(g.key);
        stats.done += 1;
      }
      save();
      setRefresh({ ...stats });
      await sleep(GAP_MS);
    }
    save();
    setRefresh(null);
    setMessage(stopRef.current ? '' : `Updated ${stats.updated} films from Wikipedia. ${stats.kept ? `${stats.kept} aren't on Wikipedia, so they keep their current details.` : ''}`);
    load();
  };

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="min-h-screen" style={{ background: 'var(--color-background)' }}>
      <TopNavigation />
      <main className="pt-16 pb-20 md:pb-8 px-4 md:px-6 max-w-3xl mx-auto">
        <div className="py-5 md:py-7">
          <Link to="/analytics" className="text-xs inline-flex items-center gap-1 mb-3" style={caption}>
            <Icon name="ArrowLeft" size={14} /> Analytics
          </Link>
          <h1 className="text-2xl md:text-3xl font-bold" style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-text-primary)' }}>
            Match my films
          </h1>
          <p className="text-sm mt-1" style={caption}>
            Finds runtime, genres, director and cast for the films you logged before matching existed.
          </p>
        </div>

        {loading ? (
          <p className="text-sm" style={caption}>Loading your films…</p>
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl p-4 md:p-5" style={card}>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div>
                  <p className="text-2xl font-semibold" style={{ fontFamily: 'var(--font-data)', color: 'var(--color-primary)' }}>{withDetails}</p>
                  <p className="text-xs" style={caption}>of {total} have details</p>
                </div>
                <div>
                  <p className="text-2xl font-semibold" style={{ fontFamily: 'var(--font-data)', color: 'var(--color-text-primary)' }}>{toLookUp.length}</p>
                  <p className="text-xs" style={caption}>films to look up</p>
                </div>
                <div>
                  <p className="text-2xl font-semibold" style={{ fontFamily: 'var(--font-data)', color: 'var(--color-warning)' }}>{toReview.length}</p>
                  <p className="text-xs" style={caption}>need your pick</p>
                </div>
              </div>

              {running ? (
                <div className="mt-4">
                  <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-2)' }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: 'var(--color-primary)' }} />
                  </div>
                  <div className="flex items-center justify-between mt-2 text-xs" style={caption}>
                    <span>{progress.done} of {progress.total} · {progress.matched} matched · {progress.unsure} to review · {progress.notFound} not found</span>
                    <button type="button" onClick={() => { stopRef.current = true; }} className="underline" style={{ color: 'var(--color-primary)' }}>Stop</button>
                  </div>
                </div>
              ) : toLookUp.length > 0 ? (
                <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                  <p className="text-xs" style={caption}>
                    Sure matches are saved automatically. Anything unsure waits below for you. You can stop any time and continue later.
                  </p>
                  <button type="button" onClick={() => run()} className="px-4 py-2 rounded-md text-sm font-medium flex-shrink-0" style={primaryBtn}>
                    {progress.done ? 'Continue' : 'Start matching'}
                  </button>
                </div>
              ) : (
                <p className="mt-4 text-xs text-center" style={caption}>
                  {toReview.length ? 'All films looked up. Pick the right film for the ones below.' : 'All done. Every film has been looked up.'}
                </p>
              )}

              {message && <p className="mt-3 text-xs" style={{ color: 'var(--color-warning)', fontFamily: 'var(--font-caption)' }}>{message}</p>}
            </div>

            {matchedGroups.length > 0 && (
              <section className="rounded-xl p-4" style={card}>
                <p className="text-sm" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>Refresh details from Wikipedia</p>
                <p className="text-xs mt-1" style={caption}>
                  Re-reads runtime, release date, director, lead cast (in billing order) and genres for your {matchedGroups.length} matched films, using each film's exact id. IMDb ratings are kept. Films you added details for yourself aren't touched.
                </p>
                {refresh ? (
                  <div className="mt-3">
                    <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-2)' }}>
                      <div className="h-full rounded-full transition-all" style={{ width: `${refresh.total ? Math.round((refresh.done / refresh.total) * 100) : 0}%`, background: 'var(--color-primary)' }} />
                    </div>
                    <div className="flex items-center justify-between mt-2 text-xs" style={caption}>
                      <span>{refresh.done} of {refresh.total} · {refresh.updated} updated · {refresh.kept} not on Wikipedia</span>
                      <button type="button" onClick={() => { stopRef.current = true; }} className="underline" style={{ color: 'var(--color-primary)' }}>Stop</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {toRefresh.length > 0 && (
                      <button type="button" disabled={running} onClick={() => runRefresh(false)} className="px-4 py-2 rounded-md text-sm font-medium" style={primaryBtn}>
                        {toRefresh.length === matchedGroups.length ? `Refresh all (${toRefresh.length})` : `Continue (${toRefresh.length} left)`}
                      </button>
                    )}
                    {toRefresh.length < matchedGroups.length && (
                      <button type="button" disabled={running} onClick={() => runRefresh(true)} className="px-3 py-2 rounded-md text-xs" style={ghostBtn}>
                        Refresh all again
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {toReview.length > 0 && (
              <section>
                <h2 className="text-base font-semibold mb-2" style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-text-primary)' }}>
                  Which film is it?
                </h2>
                <div className="space-y-3">
                  {toReview.map((g) => (
                    <div key={g.key} className="rounded-xl p-3" style={card}>
                      <p className="text-sm px-1" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>
                        {g.title}
                        <span style={caption}> · {g.language ? g.language.charAt(0).toUpperCase() + g.language.slice(1) : 'No language'} · watched {g.watchDate?.slice(0, 4)}{g.ids.length > 1 ? ` · ${g.ids.length} times` : ''}</span>
                      </p>
                      {editing === g.key ? (
                        <div className="p-1 pt-3">
                          <ManualFilmForm
                            title={g.title}
                            watchDate={g.watchDate}
                            language={g.language}
                            onSave={(film) => choose(g, film, 'manual')}
                            onCancel={() => setEditing(null)}
                          />
                        </div>
                      ) : (
                        <>
                          <div className="mt-2 space-y-1">
                            {review[g.key].map((f) => (
                              <button
                                key={f.imdbId || f.wikidataId}
                                type="button"
                                onClick={() => choose(g, f, 'confirmed')}
                                className="w-full flex items-center gap-3 p-2 rounded-md text-left hover:bg-surface-3"
                              >
                                <Thumb src={f.poster} title={f.title} />
                                <div className="min-w-0">
                                  <p className="text-sm truncate" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>{f.title}</p>
                                  <p className="text-xs truncate" style={caption}>{meta(f)}</p>
                                </div>
                              </button>
                            ))}
                          </div>
                          <div className="flex flex-wrap gap-2 p-1 pt-2">
                            <button type="button" onClick={() => setEditing(g.key)} className="px-3 py-2 rounded-md text-xs font-medium" style={primaryBtn}>
                              None of these, add details myself
                            </button>
                            <button type="button" onClick={() => choose(g, null, 'none')} className="px-3 py-2 rounded-md text-xs" style={ghostBtn}>
                              None of these, skip
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {notFoundLeft.length > 0 && (
              <section className="rounded-xl p-3" style={card}>
                {!running && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1 pb-3 mb-2" style={{ borderBottom: '1px solid var(--color-border)' }}>
                    <p className="text-xs" style={caption}>OMDb didn't have these. Wikipedia often does, especially Tamil and other Indian films.</p>
                    <button type="button" onClick={() => run(notFoundLeft, { wikiOnly: true })} className="px-3 py-2 rounded-md text-xs font-medium flex-shrink-0" style={primaryBtn}>
                      Check Wikipedia ({notFoundLeft.length})
                    </button>
                  </div>
                )}
                <button type="button" onClick={() => setShowNotFound((v) => !v)} className="w-full flex items-center justify-between px-1 text-left">
                  <span className="text-sm" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>
                    Not found yet ({notFoundLeft.length})
                    <span className="block text-xs" style={caption}>Add runtime and genres yourself so these count in your Taste stats.</span>
                  </span>
                  <Icon name={showNotFound ? 'ChevronUp' : 'ChevronDown'} size={16} color="var(--color-text-secondary)" />
                </button>
                {showNotFound && (
                  <div className="mt-2 divide-y" style={{ borderColor: 'var(--color-border)' }}>
                    {notFoundLeft.map((g) => (
                      <div key={g.key} className="py-2 px-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm truncate" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>
                            {g.title}
                            <span style={caption}> · {g.watchDate?.slice(0, 4)}{g.ids.length > 1 ? ` · ${g.ids.length} times` : ''}</span>
                          </p>
                          {editing !== g.key && (
                            <button type="button" onClick={() => setEditing(g.key)} className="text-xs underline flex-shrink-0" style={{ color: 'var(--color-primary)' }}>
                              Add details
                            </button>
                          )}
                        </div>
                        {editing === g.key && (
                          <div className="pt-3">
                            <ManualFilmForm
                              title={g.title}
                              watchDate={g.watchDate}
                              language={g.language}
                              onSave={(film) => choose(g, film, 'manual')}
                              onCancel={() => setEditing(null)}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default MatchFilms;
