import React from 'react';
import { Link } from 'react-router-dom';
import Icon from 'components/AppIcon';

// Taste stats from the film details on each entry (OMDb match or typed in by
// the user). Entries without details are left out and the coverage line says
// so, rather than guessing. Counts are watches, so a rewatch counts again.

const HAS_DETAILS = ['auto', 'confirmed', 'manual'];

const caption = { fontFamily: 'var(--font-caption)', color: 'var(--color-text-secondary)' };
const card = { background: 'var(--color-card)', border: '1px solid var(--color-border)' };
const heading = { fontFamily: 'var(--font-heading)', color: 'var(--color-text-primary)' };

const tally = (entries, field, limit) => {
  const counts = new Map();
  for (const e of entries) for (const v of e[field] || []) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
};

const hoursMinutes = (mins) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h.toLocaleString('en-IN')} h ${m} min` : `${m} min`;
};

const Card = ({ title, subtitle, children }) => (
  <div className="rounded-xl p-4 md:p-6 h-full" style={card}>
    <h3 className="text-base md:text-lg font-semibold" style={heading}>{title}</h3>
    {subtitle && <p className="text-xs mt-0.5 mb-4" style={caption}>{subtitle}</p>}
    {children}
  </div>
);

const BarList = ({ items, total }) => (
  <div className="space-y-2">
    {items.map((it) => {
      const pct = total ? Math.round((it.count / total) * 100) : 0;
      return (
        <div key={it.name}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium truncate pr-2" style={{ color: 'var(--color-text-primary)', fontFamily: 'var(--font-caption)' }}>{it.name}</span>
            <span className="text-xs flex-shrink-0" style={{ color: 'var(--color-text-secondary)', fontFamily: 'var(--font-data)' }}>{it.count} ({pct}%)</span>
          </div>
          <div className="w-full h-1 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-2)' }}>
            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--color-primary)' }} />
          </div>
        </div>
      );
    })}
  </div>
);

const NameList = ({ items }) => (
  <ol className="space-y-1.5">
    {items.map((it, i) => (
      <li key={it.name} className="flex items-center justify-between text-xs" style={{ fontFamily: 'var(--font-caption)' }}>
        <span className="truncate pr-2" style={{ color: 'var(--color-text-primary)' }}>
          <span style={{ color: 'var(--color-text-secondary)', fontFamily: 'var(--font-data)' }}>{i + 1}.</span> {it.name}
        </span>
        <span style={{ color: 'var(--color-text-secondary)', fontFamily: 'var(--font-data)' }}>{it.count}</span>
      </li>
    ))}
  </ol>
);

const Stat = ({ label, value, sub }) => (
  <div className="rounded-lg p-3" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
    <p className="text-xs" style={caption}>{label}</p>
    <p className="text-lg font-semibold mt-0.5" style={{ fontFamily: 'var(--font-data)', color: 'var(--color-text-primary)' }}>{value}</p>
    {sub && <p className="text-[11px] mt-0.5 truncate" style={caption}>{sub}</p>}
  </div>
);

const TastePanel = ({ entries = [], allEntries = [] }) => {
  const known = entries.filter((e) => HAS_DETAILS.includes(e.film_match));
  const unmatchedAll = allEntries.filter((e) => !e.film_match).length;

  const genres = tally(known, 'genres', 8);
  const directors = tally(known, 'directors', 5);
  const actors = tally(known, 'actors', 8);

  const timed = known.filter((e) => e.runtime_minutes > 0);
  const totalMins = timed.reduce((s, e) => s + e.runtime_minutes, 0);
  const avgMins = timed.length ? Math.round(totalMins / timed.length) : 0;
  const longest = timed.reduce((a, e) => (!a || e.runtime_minutes > a.runtime_minutes ? e : a), null);

  const rated = known.filter((e) => e.imdb_rating != null);
  const avgRating = rated.length ? rated.reduce((s, e) => s + Number(e.imdb_rating), 0) / rated.length : null;
  const best = rated.reduce((a, e) => (!a || Number(e.imdb_rating) > Number(a.imdb_rating) ? e : a), null);
  const worst = rated.reduce((a, e) => (!a || Number(e.imdb_rating) < Number(a.imdb_rating) ? e : a), null);

  const filmName = (e) => e?.film_title || e?.movie_name;

  return (
    <div className="space-y-6">
      <div className="rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={card}>
        <p className="text-sm" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>
          Based on <b>{known.length}</b> of {entries.length} films in this period that have film details.
          {entries.length > known.length && <span style={caption}> The rest are left out, not guessed.</span>}
        </p>
        {unmatchedAll > 0 && (
          <Link to="/match-films" className="px-3 py-2 rounded-md text-xs font-medium text-center flex-shrink-0" style={{ fontFamily: 'var(--font-caption)', background: 'var(--color-primary)', color: 'var(--color-primary-foreground)' }}>
            Match my films ({unmatchedAll} left)
          </Link>
        )}
        {unmatchedAll === 0 && entries.length > known.length && (
          <Link to="/match-films" className="text-xs underline flex-shrink-0" style={{ color: 'var(--color-primary)' }}>Add missing details</Link>
        )}
      </div>

      {known.length === 0 ? (
        <div className="rounded-xl p-8 flex flex-col items-center gap-3 text-center" style={card}>
          <Icon name="Clapperboard" size={28} color="var(--color-text-secondary)" strokeWidth={1.5} />
          <p className="text-sm" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>No film details for this period yet</p>
          <p className="text-xs max-w-xs" style={caption}>Match your films to see your favourite genres, directors and actors here.</p>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Time in the theatre" value={hoursMinutes(totalMins)} sub={`across ${timed.length} films`} />
            <Stat label="Average runtime" value={avgMins ? `${avgMins} min` : '—'} />
            <Stat label="Longest film" value={longest ? `${longest.runtime_minutes} min` : '—'} sub={filmName(longest)} />
            <Stat label="Average IMDb rating" value={avgRating != null ? avgRating.toFixed(1) : '—'} sub={best && worst && best !== worst ? `High ${Number(best.imdb_rating).toFixed(1)} ${filmName(best)} · Low ${Number(worst.imdb_rating).toFixed(1)} ${filmName(worst)}` : undefined} />
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card title="Genres" subtitle="A film can have more than one genre">
              {genres.length ? <BarList items={genres} total={known.length} /> : <p className="text-xs" style={caption}>No genres yet</p>}
            </Card>
            <Card title="Directors" subtitle="Most watched">
              {directors.length ? <NameList items={directors} /> : <p className="text-xs" style={caption}>No directors yet</p>}
            </Card>
            <Card title="Actors" subtitle="Lead cast, most watched">
              {actors.length ? <NameList items={actors} /> : <p className="text-xs" style={caption}>No actors yet</p>}
            </Card>
          </section>
        </>
      )}
    </div>
  );
};

export default TastePanel;
