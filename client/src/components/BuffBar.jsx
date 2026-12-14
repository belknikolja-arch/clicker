import { useEffect, useState } from 'react';

/**
 * Полоса активных бонусов с обратным отсчётом.
 * Обновляется 10 раз в секунду, чтобы таймер был «живым».
 */
export default function BuffBar({ buffs }) {
  const [, forceTick] = useState(0);

  useEffect(() => {
    if (buffs.length === 0) return undefined;
    const timer = setInterval(() => forceTick((n) => n + 1), 100);
    return () => clearInterval(timer);
  }, [buffs.length]);

  if (buffs.length === 0) return null;
  const now = Date.now();

  return (
    <div className="buffbar" role="status" aria-live="polite">
      {buffs.map((buff) => {
        const left = Math.max(0, buff.until - now);
        const width = Math.max(0, Math.min(100, (left / buff.durationMs) * 100));
        return (
          <div key={buff.id} className="buff" title={`${buff.name} — ×${buff.mult}`}>
            <span className="buff__emoji" aria-hidden="true">{buff.emoji}</span>
            <span className="buff__text">
              <span className="buff__name">{buff.name}</span>
              <span className="buff__mult">
                ×{buff.mult} · {(left / 1000).toFixed(1)} с
              </span>
            </span>
            <span className="buff__bar" aria-hidden="true">
              <span className="buff__fill" style={{ width: `${width}%` }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
