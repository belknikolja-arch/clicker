import { useEffect, useState } from 'react';

/**
 * Золотое печенье: раз в 1–2 минуты появляется в случайном месте экрана
 * и мерцает до GOLDEN_LIFETIME_MS. Клик по нему даёт случайный бонус.
 */
export default function GoldenCookie({ x, y, effect, lifetimeMs, onClick }) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setLeaving(true), lifetimeMs - 600);
    return () => clearTimeout(timer);
  }, [lifetimeMs]);

  return (
    <button
      type="button"
      className={`golden-cookie ${leaving ? 'golden-cookie--leaving' : ''}`}
      style={{ left: `${x}%`, top: `${y}%` }}
      onClick={onClick}
      title={effect.name}
      aria-label={`Золотое печенье: ${effect.name} — ${effect.desc}`}
    >
      <span className="golden-cookie__emoji" aria-hidden="true">🍪</span>
      <span className="golden-cookie__glow" aria-hidden="true" />
    </button>
  );
}
