import React from 'react';
import Icon from 'components/AppIcon';
import { useCurrency } from 'context/CurrencyContext';

// Films per screen type (Standard, IMAX, PXL, BigPix, EPIQ, and any type
// added later), with the average price of one ticket on that screen.
// Entries saved without a screen type are counted separately, not guessed.

const LABELS = { standard: 'Standard', imax: 'IMAX', bigpix: 'BigPix', pxl: 'PXL', epiq: 'EPIQ' };
const label = (v) => LABELS[v] || v.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const caption = { fontFamily: 'var(--font-caption)', color: 'var(--color-text-secondary)' };

const ScreensPanel = ({ entries = [] }) => {
  const { formatCurrency } = useCurrency();
  const map = new Map();
  let unknown = 0;
  for (const e of entries) {
    const key = String(e?.screen_type || '').trim().toLowerCase();
    if (!key) { unknown += 1; continue; }
    if (!map.has(key)) map.set(key, { key, count: 0, spend: 0, tickets: 0 });
    const s = map.get(key);
    s.count += 1;
    const cost = parseFloat(e?.cost_ticket) || 0;
    if (cost > 0) {
      s.spend += cost;
      s.tickets += parseInt(e?.ticket_count, 10) || 1;
    }
  }
  const screens = [...map.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  const known = entries.length - unknown;

  return (
    <div className="rounded-xl p-4 md:p-6" style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}>
      <div className="flex items-center gap-2 mb-0.5">
        <Icon name="MonitorPlay" size={18} color="var(--color-primary)" />
        <h3 className="text-base md:text-lg font-semibold" style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-text-primary)' }}>Screens</h3>
      </div>
      <p className="text-xs mb-4" style={caption}>
        Films by screen type, with the average price of one ticket
        {unknown > 0 ? ` · ${unknown} ${unknown === 1 ? 'film has' : 'films have'} no screen type` : ''}
      </p>

      {screens.length === 0 ? (
        <p className="text-xs" style={caption}>No screen types recorded in this period.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {screens.map((s) => {
            const pct = known ? Math.round((s.count / known) * 100) : 0;
            return (
              <div key={s.key} className="rounded-lg p-3" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
                <p className="text-xs" style={caption}>{label(s.key)}</p>
                <p className="text-2xl font-semibold mt-0.5" style={{ fontFamily: 'var(--font-data)', color: 'var(--color-primary)' }}>{s.count}</p>
                <p className="text-[11px]" style={caption}>{pct}% of films</p>
                <div className="w-full h-1 rounded-full overflow-hidden mt-1.5" style={{ background: 'var(--color-background)' }}>
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--color-primary)' }} />
                </div>
                <p className="text-[11px] mt-2" style={caption}>
                  {s.tickets ? <>Avg ticket <span style={{ fontFamily: 'var(--font-data)', color: 'var(--color-text-primary)' }}>{formatCurrency(s.spend / s.tickets)}</span></> : 'No paid tickets'}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ScreensPanel;
