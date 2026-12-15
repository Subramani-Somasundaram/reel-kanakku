import React, { useEffect, useRef, useState } from 'react';
import Icon from 'components/AppIcon';
import { searchFilms } from 'utils/film';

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

// Finds the film for this entry and lets the user confirm it, so poster and
// details come from the right film. value: { film, match } where match is
// 'confirmed' | 'auto' | 'none' | null.
const FilmMatchPicker = ({ title, watchDate, language, value, onChange }) => {
  const [state, setState] = useState({ loading: false, error: '', candidates: [], searchedFor: '' });
  const [open, setOpen] = useState(false);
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
  // already confirmed a film for this entry.
  useEffect(() => {
    if (!ready || value?.match === 'confirmed' || key === lastKey.current) return;
    const t = setTimeout(run, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  const pick = (film) => {
    onChange({ film, match: film ? 'confirmed' : 'none' });
    setOpen(false);
  };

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

      {ready && !state.loading && !state.error && value?.film && !open && (
        <div className="rounded-lg p-3 flex items-center gap-3" style={box}>
          <Thumb src={value.film.poster} title={value.film.title} />
          <div className="min-w-0 flex-1">
            <p className="text-sm truncate" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>{value.film.title}</p>
            <p className="text-xs truncate" style={caption}>{meta(value.film)}</p>
            <p className="text-[11px] mt-0.5" style={{ color: value.match === 'confirmed' ? 'var(--color-success)' : 'var(--color-text-secondary)', fontFamily: 'var(--font-caption)' }}>
              {value.match === 'confirmed' ? 'Confirmed' : 'Best match'}
            </p>
          </div>
          <button type="button" onClick={() => (state.candidates.length ? setOpen(true) : run().then(() => setOpen(true)))} className="text-xs underline flex-shrink-0" style={{ color: 'var(--color-primary)' }}>
            Not this film?
          </button>
        </div>
      )}

      {ready && !state.loading && !state.error && value?.match === 'none' && !open && (
        <div className="rounded-lg p-3 text-xs flex items-center justify-between gap-2" style={box}>
          <span style={caption}>No film details found. Upload a poster below if you like; this film is left out of genre and runtime stats.</span>
          {state.candidates.length > 0 && (
            <button type="button" onClick={() => setOpen(true)} className="underline flex-shrink-0" style={{ color: 'var(--color-primary)' }}>Choose</button>
          )}
        </div>
      )}

      {ready && open && !state.loading && (
        <div className="rounded-lg p-2 space-y-1" style={box}>
          <p className="text-xs px-1 pb-1" style={caption}>Which film is “{state.searchedFor}”?</p>
          {state.candidates.map((f) => (
            <button
              key={f.imdbId}
              type="button"
              onClick={() => pick(f)}
              className="w-full flex items-center gap-3 p-2 rounded-md text-left hover:bg-surface-3"
              style={{ border: value?.film?.imdbId === f.imdbId ? '1px solid var(--color-primary)' : '1px solid transparent' }}
            >
              <Thumb src={f.poster} title={f.title} />
              <div className="min-w-0">
                <p className="text-sm truncate" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>{f.title}</p>
                <p className="text-xs truncate" style={caption}>{meta(f)}</p>
              </div>
            </button>
          ))}
          <button type="button" onClick={() => pick(null)} className="w-full text-xs p-2 rounded-md text-left hover:bg-surface-3" style={caption}>
            None of these
          </button>
        </div>
      )}
    </div>
  );
};

export default FilmMatchPicker;
