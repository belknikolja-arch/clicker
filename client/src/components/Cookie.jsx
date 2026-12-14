import { useEffect, useRef, useState } from 'react';
import { fmt } from '../game';

/** crypto.randomUUID есть только в secure-контекстах — нужен запасной вариант */
const newId = () =>
  globalThis.crypto?.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Центральная панель: счётчик печенья, большая кликабельная печенька
 * с всплывающими «+N» и блок статистики.
 */
export default function Cookie({
  cookies, total, clicks, goldenCaught, cps, baseCps, clickPower, buildingCount, onClick,
}) {
  const [floats, setFloats] = useState([]);
  const timers = useRef(new Set());

  // не оставляем висячих таймеров после размонтирования
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const handleClick = (e) => {
    onClick();

    // всплывающий «+N» в точке клика (для клавиатуры — по центру печеньки)
    const rect = e.currentTarget.getBoundingClientRect();
    const id = newId();
    const keyboard = e.clientX === 0 && e.clientY === 0;
    const x = keyboard ? rect.width / 2 : e.clientX - rect.left + (Math.random() * 36 - 18);
    const y = keyboard ? rect.height / 2 : e.clientY - rect.top - 12;
    const text = `+${fmt(Math.max(1, clickPower))}`;
    setFloats((f) => [...f.slice(-19), { id, x, y, text }]);
    timers.current.add(setTimeout(() => {
      setFloats((f) => f.filter((t) => t.id !== id));
      timers.current.delete(id);
    }, 900));
  };

  const bonus = baseCps > 0 && cps > baseCps;

  return (
    <section className="cookie-panel">
      <div className="counter">
        <h1 className="counter__value">{fmt(cookies)} 🍪</h1>
        <p className="counter__cps">
          <strong className={bonus ? 'counter__cps--bonus' : ''}>{fmt(cps)}</strong> в секунду
          {' · '}клик <strong>+{fmt(clickPower)}</strong>
        </p>
        <p className="counter__flags">
          {bonus
            ? <span className="counter__bonus-tag">🔥 бонус ×{(cps / baseCps).toFixed(1).replace('.', ',')}</span>
            : <span className="counter__flags-empty" aria-hidden="true">.</span>}
        </p>
      </div>

      <button className="cookie" onClick={handleClick} aria-label="Испечь печенье">
        <span className="cookie__emoji" aria-hidden="true">🍪</span>
        <span className="cookie__ring" aria-hidden="true" />
        {floats.map((f) => (
          <span key={f.id} className="float" style={{ left: f.x, top: f.y }} aria-hidden="true">
            {f.text}
          </span>
        ))}
      </button>

      <dl className="stats">
        <div><dt>Всего испечено</dt><dd>{fmt(total)}</dd></div>
        <div><dt>Кликов</dt><dd>{clicks.toLocaleString('ru-RU')}</dd></div>
        <div><dt>Построек</dt><dd>{buildingCount}</dd></div>
        {goldenCaught > 0 && (
          <div className="stats__gold"><dt>Золотых 🍪</dt><dd>{goldenCaught}</dd></div>
        )}
      </dl>
    </section>
  );
}
