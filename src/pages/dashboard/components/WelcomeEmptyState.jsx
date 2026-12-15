import React from "react";
import Icon from "components/AppIcon";
import Button from "components/ui/Button";

const FEATURES = [
  { icon: "Ticket", title: "Every show, every rupee", text: "Tickets, snacks, parking and booking fees, all in one place." },
  { icon: "Flame", title: "FDFS & opening days", text: "Flag first-day first-shows and see how often you're there on day one." },
  { icon: "BarChart3", title: "Your cinema year in numbers", text: "Favourite theatres, languages, companions and streaks." },
];

// Shown on the dashboard until the first entry is saved, in place of a wall of zeros.
const WelcomeEmptyState = ({ name, onAdd }) => (
  <div
    className="rounded-2xl p-6 md:p-10 text-center"
    style={{ background: "var(--color-card)", border: "1px solid var(--color-border)", boxShadow: "var(--shadow-md)" }}
  >
    <div
      className="w-14 h-14 mx-auto mb-5 rounded-2xl flex items-center justify-center"
      style={{ background: "color-mix(in srgb, var(--color-primary) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)" }}
    >
      <Icon name="Clapperboard" size={26} color="var(--color-primary)" strokeWidth={1.8} />
    </div>
    <h2 className="text-2xl md:text-3xl mb-2" style={{ fontFamily: "var(--font-heading)", color: "var(--color-text-primary)" }}>
      {name ? `Welcome, ${name}` : "Welcome to Reel Kanakku"}
    </h2>
    <p className="text-sm md:text-base max-w-md mx-auto mb-7" style={{ fontFamily: "var(--font-caption)", color: "var(--color-text-secondary)" }}>
      Keep the kanakku of every movie you watch in theatres. Start with the last film you saw; your stats build from there.
    </p>
    <Button variant="default" size="lg" iconName="Plus" iconPosition="left" iconSize={18} onClick={onAdd}>
      Log your last movie
    </Button>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4 mt-9 text-left">
      {FEATURES.map((f) => (
        <div key={f.title} className="rounded-xl p-4" style={{ background: "var(--color-surface-2)", border: "1px solid var(--color-border)" }}>
          <Icon name={f.icon} size={18} color="var(--color-primary)" strokeWidth={1.8} />
          <p className="mt-2 text-sm font-semibold" style={{ fontFamily: "var(--font-caption)", color: "var(--color-text-primary)" }}>{f.title}</p>
          <p className="mt-1 text-xs" style={{ fontFamily: "var(--font-caption)", color: "var(--color-text-secondary)" }}>{f.text}</p>
        </div>
      ))}
    </div>
  </div>
);

export default WelcomeEmptyState;
