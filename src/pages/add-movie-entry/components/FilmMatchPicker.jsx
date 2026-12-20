import React, { useEffect, useRef, useState } from 'react';
import Icon from 'components/AppIcon';
import { searchFilms, completeFilm } from 'utils/film';

const Thumb = ({ src, title }) => (
  <div
    className="w-12 h-[72px] rounded-md overflow-hidden flex-shrink-0 flex items-center justify-center"
    style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
  >
    {src ? <img src={src} alt={title} className="w-full h-full object-cover" /> : <Icon name="Film" size={18} color="var(--color-text-secondary)" />}
  </div>
);

const meta = (f) =>
  [f.year, f.languages?.[0], f.runtimeMinutes ? `${f.runtimeMinutes} min` : null, f.genres?.slice(0, 2).join(', ')]
    .filter(Boolean)
    .join(' · ');

const GENRES = [
  'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary',
  'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Musical', 'Mystery',
  'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western',
];

const splitNames = (text) =>
  (text || '').split(',').map((x) => x.trim()).filter(Boolean);

// Details the user types in when OMDb doesn't have the film. Genres come from
// the same list OMDb uses, so they group with matched films in the stats.
const ManualFilmForm = ({ title, watchDate, language, initial, onSave, onCancel }) => {
  const [runtime, setRuntime] = useState(initial?.runtimeMinutes ? String(initial.runtimeMinutes) : '');
  const [year, setYear] = useState(String(initial?.year || /^\d{4}/.exec(watchDate || '')?.[0] || ''));
  const [genres, setGenres] = useState(initial?.genres || []);
  const [directors, setDirectors] = useState((initial?.directors || []).join(', '));
  const [actors, setActors] = useState((initial?.actors || []).join(', '));

  const toggle = (g) => setGenres((list) => (list.includes(g) ? list.filter((x) => x !== g) : [...list, g]));
  const field = 'w-full h-10 rounded-md px-3 text-sm';
  const fieldStyle = { background: 'var(--color-surface-1, var(--color-background))', border: '1px solid var(--color-border)', color: 'var(--color-text-primary)' };
  const label = 'block text-xs mb-1';
  const labelStyle = { fontFamily: 'var(--font-caption)', color: 'var(--color-text-secondary)' };

  const save = () => {
    const mins = parseInt(runtime, 10);
    const yr = parseInt(year, 10);
    onSave({
      imdbId: null,
      title: title?.trim() || '',
      year: yr > 1800 ? yr : null,
      releaseDate: null,
      runtimeMinutes: mins > 0 ? mins : null,
      genres,
      directors: splitNames(directors),
      actors: splitNames(actors),
      languages: language ? [language.charAt(0).toUpperCase() + language.slice(1)] : [],
      imdbRating: null,
      poster: null,
    });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={label} style={labelStyle}>Runtime (minutes)</label>
          <input type="number" inputMode="numeric" min="1" placeholder="e.g. 148" value={runtime} onChange={(e) => setRuntime(e.target.value)} className={field} style={fieldStyle} />
        </div>
        <div>
          <label className={label} style={labelStyle}>Release year</label>
          <input type="number" inputMode="numeric" min="1900" placeholder="e.g. 2026" value={year} onChange={(e) => setYear(e.target.value)} className={field} style={fieldStyle} />
        </div>
      </div>
      <div>
        <p className={label} style={labelStyle}>Genres</p>
        <div className="flex flex-wrap gap-1.5">
          {GENRES.map((g) => {
            const on = genres.includes(g);
            return (
              <button
                key={g}
                type="button"
                onClick={() => toggle(g)}
                className="px-2.5 py-1 rounded-full text-xs"
                style={{
                  fontFamily: 'var(--font-caption)',
                  border: `1px solid ${on ? 'var(--color-primary)' : 'var(--color-border)'}`,
                  background: on ? 'var(--color-primary)' : 'transparent',
                  color: on ? 'var(--color-primary-foreground, #111)' : 'var(--color-text-secondary)',
                }}
              >
                {g}
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <label className={label} style={labelStyle}>Director(s), separated by commas</label>
        <input type="text" placeholder="e.g. Lokesh Kanagaraj" value={directors} onChange={(e) => setDirectors(e.target.value)} className={field} style={fieldStyle} />
      </div>
      <div>
        <label className={label} style={labelStyle}>Lead actors, separated by commas</label>
        <input type="text" placeholder="e.g. Vijay, Trisha" value={actors} onChange={(e) => setActors(e.target.value)} className={field} style={fieldStyle} />
      </div>
      <div className="flex gap-2 justify-end pt-1">
        <button type="button" onClick={onCancel} className="px-3 py-2 rounded-md text-xs" style={{ ...labelStyle, border: '1px solid var(--color-border)' }}>
          Cancel
        </button>
        <button type="button" onClick={save} className="px-3 py-2 rounded-md text-xs font-medium" style={{ fontFamily: 'var(--font-caption)', background: 'var(--color-primary)', color: 'var(--color-primary-foreground, #111)' }}>
          Use these details
        </button>
      </div>
    </div>
  );
};

// Finds the film for this entry and lets the user confirm it, so poster and
// details come from the right film. value: { film, match } where match is
// 'confirmed' | 'auto' | 'manual' | 'none' | null.
const FilmMatchPicker = ({ title, watchDate, language, value, onChange }) => {
  const [state, setState] = useState({ loading: false, error: '', candidates: [], searchedFor: '' });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const lastKey = useRef('');

  const key = `${title?.trim().toLowerCase()}|${watchDate?.slice(0, 4)}|${language}`;
  const ready = Boolean(title?.trim()?.length >= 2 && language);

  const run = async () => {
    lastKey.current = key;
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const { candidates = [], confident } = await searchFilms({ title, watchDate, language });
      if (lastKey.current !== key) return;
      setState({ loading: false, error: '', candidates, searchedFor: title.trim() });
      if (candidates.length === 0) {
        onChange({ film: null, match: 'none' });
        setOpen(false);
      } else if (confident) {
        onChange({ film: candidates[0], match: 'auto' });
        setOpen(false);
      } else {
        onChange({ film: null, match: null });
        setOpen(true);
      }
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  };

  // Look up automatically once title and language are set, unless the user
  // already confirmed a film or typed the details in for this entry.
  useEffect(() => {
    if (!ready || value?.match === 'confirmed' || value?.match === 'manual' || key === lastKey.current) return;
    const t = setTimeout(run, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  const pick = async (film) => {
    onChange({ film, match: film ? 'confirmed' : 'none' });
    setOpen(false);
    if (film && film.imdbRating == null && film.imdbId) {
      const full = await completeFilm(film);
      if (full !== film) onChange({ film: full, match: 'confirmed' });
    }
  };

  const saveManual = (film) => {
    onChange({ film, match: 'manual' });
    setEditing(false);
    setOpen(false);
  };

  const showList = () => (state.candidates.length ? setOpen(true) : run().then(() => setOpen(true)));

  const box = { background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' };
  const caption = { fontFamily: 'var(--font-caption)', color: 'var(--color-text-secondary)' };

  return (
    <div className="md:col-span-2">
      <p className="text-sm font-medium mb-2" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>
        Film <span className="font-normal" style={caption}>(for poster, runtime & genre)</span>
      </p>

      {!ready && <p className="text-xs" style={caption}>Enter the movie name and language to find the film.</p>}

      {ready && state.loading && (
        <div className="rounded-lg p-3 flex items-center gap-2 text-xs" style={{ ...box, ...caption }}>
          <div className="w-4 h-4 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />
          Finding “{title}”…
        </div>
      )}

      {ready && state.error && !state.loading && (
        <div className="rounded-lg p-3 text-xs flex items-center justify-between gap-2" style={box}>
          <span style={{ color: 'var(--color-warning)', fontFamily: 'var(--font-caption)' }}>{state.error}</span>
          <button type="button" onClick={run} className="underline" style={{ color: 'var(--color-primary)' }}>Retry</button>
        </div>
      )}

      {ready && !state.loading && !state.error && value?.film && value?.match !== 'manual' && !open && !editing && (
        <div className="rounded-lg p-3 flex items-center gap-3" style={box}>
          <Thumb src={value.film.poster} title={value.film.title} />
          <div className="min-w-0 flex-1">
            <p className="text-sm truncate" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>{value.film.title}</p>
            <p className="text-xs truncate" style={caption}>{meta(value.film)}</p>
            <p className="text-[11px] mt-0.5" style={{ color: value.match === 'confirmed' ? 'var(--color-success)' : 'var(--color-text-secondary)', fontFamily: 'var(--font-caption)' }}>
              {value.match === 'confirmed' ? 'Confirmed' : 'Best match'}
            </p>
          </div>
          <button type="button" onClick={showList} className="text-xs underline flex-shrink-0" style={{ color: 'var(--color-primary)' }}>
            Not this film?
          </button>
        </div>
      )}

      {ready && !state.loading && !state.error && value?.match === 'manual' && value?.film && !open && !editing && (
        <div className="rounded-lg p-3 flex items-center gap-3" style={box}>
          <Thumb src={null} title={value.film.title} />
          <div className="min-w-0 flex-1">
            <p className="text-sm truncate" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>{value.film.title}</p>
            <p className="text-xs truncate" style={caption}>{meta(value.film) || 'No details yet'}</p>
            <p className="text-[11px] mt-0.5" style={caption}>Your details</p>
          </div>
          <div className="flex flex-col items-end gap-1 flex-shrink-0">
            <button type="button" onClick={() => setEditing(true)} className="text-xs underline" style={{ color: 'var(--color-primary)' }}>Edit details</button>
            <button type="button" onClick={showList} className="text-xs underline" style={{ color: 'var(--color-text-secondary)' }}>Search again</button>
          </div>
        </div>
      )}

      {ready && !state.loading && !state.error && value?.match === 'none' && !open && !editing && (
        <div className="rounded-lg p-3 space-y-2" style={box}>
          <p className="text-xs" style={caption}>
            Not found on OMDb. Add the runtime and genres yourself so this film counts in your stats, and upload a poster below if you like.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setEditing(true)} className="px-3 py-2 rounded-md text-xs font-medium" style={{ fontFamily: 'var(--font-caption)', background: 'var(--color-primary)', color: 'var(--color-primary-foreground, #111)' }}>
              Add details yourself
            </button>
            {state.candidates.length > 0 && (
              <button type="button" onClick={() => setOpen(true)} className="px-3 py-2 rounded-md text-xs" style={{ ...caption, border: '1px solid var(--color-border)' }}>
                Back to suggestions
              </button>
            )}
          </div>
        </div>
      )}

      {ready && editing && (
        <div className="rounded-lg p-3" style={box}>
          <p className="text-xs pb-3" style={caption}>Details for “{title?.trim()}”</p>
          <ManualFilmForm
            title={title}
            watchDate={watchDate}
            language={language}
            initial={value?.match === 'manual' ? value.film : null}
            onSave={saveManual}
            onCancel={() => setEditing(false)}
          />
        </div>
      )}

      {ready && open && !editing && !state.loading && (
        <div className="rounded-lg p-2 space-y-1" style={box}>
          <p className="text-xs px-1 pb-1" style={caption}>Which film is “{state.searchedFor}”?</p>
          {state.candidates.map((f) => (
            <button
              key={f.imdbId || f.wikidataId}
              type="button"
              onClick={() => pick(f)}
              className="w-full flex items-center gap-3 p-2 rounded-md text-left hover:bg-surface-3"
              style={{ border: (value?.film?.imdbId || value?.film?.wikidataId) === (f.imdbId || f.wikidataId) ? '1px solid var(--color-primary)' : '1px solid transparent' }}
            >
              <Thumb src={f.poster} title={f.title} />
              <div className="min-w-0">
                <p className="text-sm truncate" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>{f.title}</p>
                <p className="text-xs truncate" style={caption}>{meta(f)}</p>
              </div>
            </button>
          ))}
          <div className="flex flex-wrap gap-2 p-1 pt-2">
            <button type="button" onClick={() => { pick(null); setEditing(true); }} className="px-3 py-2 rounded-md text-xs font-medium" style={{ fontFamily: 'var(--font-caption)', background: 'var(--color-primary)', color: 'var(--color-primary-foreground, #111)' }}>
              None of these, add details myself
            </button>
            <button type="button" onClick={() => pick(null)} className="px-3 py-2 rounded-md text-xs" style={{ ...caption, border: '1px solid var(--color-border)' }}>
              None of these, skip
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export { ManualFilmForm, Thumb, meta };
export default FilmMatchPicker;
