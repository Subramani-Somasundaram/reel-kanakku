import React, { useMemo, useState } from 'react';
import Icon from 'components/AppIcon';
import { formatWatchDate } from 'utils/formatDate';

// Every film watched more than once in the selected period, grouped by how
// many times (4×, 3×, 2×). Each group folds open to list the films with the
// date and theatre of every viewing.

const caption = { fontFamily: 'var(--font-caption)', color: 'var(--color-text-secondary)' };

export const groupRepeats = (entries = []) => {
  const map = new Map();
  for (const e of entries) {
    const name = (e?.movie_name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!map.has(key)) map.set(key, { name, viewings: [] });
    map.get(key).viewings.push(e);
  }
  return [...map.values()]
    .filter((f) => f.viewings.length > 1)
    // Latest first: viewings within a film, and films by their latest viewing.
    .map((f) => ({ ...f, viewings: f.viewings.sort((a, b) => String(b.watch_date).localeCompare(String(a.watch_date))) }))
    .sort((a, b) => b.viewings.length - a.viewings.length
      || String(b.viewings[0].watch_date).localeCompare(String(a.viewings[0].watch_date)));
};

const RepeatsPanel = ({ entries = [] }) => {
  const films = useMemo(() => groupRepeats(entries), [entries]);
  const groups = useMemo(() => {
    const byCount = new Map();
    for (const f of films) {
      const n = f.viewings.length;
      if (!byCount.has(n)) byCount.set(n, []);
      byCount.get(n).push(f);
    }
    return [...byCount.entries()].sort((a, b) => b[0] - a[0]);
  }, [films]);
  const [open, setOpen] = useState(() => new Set(groups.length ? [groups[0][0]] : []));

  const toggle = (n) => setOpen((s) => {
    const next = new Set(s);
    if (next.has(n)) next.delete(n); else next.add(n);
    return next;
  });

  const viewings = films.reduce((s, f) => s + f.viewings.length, 0);

  return (
    <div className="rounded-xl p-4 md:p-6" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}>
      <h3 className="text-base md:text-lg font-semibold" style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-text-primary)' }}>
        Repeats
      </h3>
      <p className="text-xs mt-0.5 mb-4" style={caption}>
        {films.length ? `${films.length} films seen more than once · ${viewings} viewings` : 'No film watched more than once in this period'}
      </p>

      <div className="space-y-2">
        {groups.map(([n, list]) => {
          const isOpen = open.has(n);
          return (
            <div key={n} className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--color-border)' }}>
              <button
                type="button"
                onClick={() => toggle(n)}
                aria-expanded={isOpen}
                className="w-full flex items-center justify-between px-3 py-2.5 text-left"
                style={{ background: 'var(--color-surface-2)' }}
              >
                <span className="flex items-center gap-2">
                  <span className="text-sm font-semibold" style={{ fontFamily: 'var(--font-data)', color: 'var(--color-primary)' }}>{n}×</span>
                  <span className="text-xs" style={caption}>{list.length} {list.length === 1 ? 'film' : 'films'}</span>
                </span>
                <Icon name={isOpen ? 'ChevronUp' : 'ChevronDown'} size={16} color="var(--color-text-secondary)" />
              </button>
              {isOpen && (
                <ul className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                  {list.map((f) => (
                    <li key={f.name} className="px-3 py-2.5">
                      <p className="text-sm" style={{ fontFamily: 'var(--font-caption)', color: 'var(--color-text-primary)' }}>{f.name}</p>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {f.viewings.map((v) => (
                          <span
                            key={v.id}
                            className="text-[11px] px-2 py-0.5 rounded"
                            style={{ ...caption, background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
                          >
                            {formatWatchDate(v.watch_date, { alwaysYear: true })}
                            {v.theatre ? ` · ${v.theatre}` : ''}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default RepeatsPanel;
