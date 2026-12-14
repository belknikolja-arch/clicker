import { ACHIEVEMENTS } from '../game';

/**
 * Модальное окно со всеми достижениями: полученные подсвечены,
 * остальные показаны приглушённо (видно, к чему стремиться).
 */
export default function AchievementsModal({ unlocked, onClose }) {
  const have = new Set(unlocked);
  const done = unlocked.length;

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Достижения" onClick={onClose}>
      <div className="modal__box" onClick={(e) => e.stopPropagation()}>
        <header className="modal__head">
          <h2 className="modal__title">
            🏆 Достижения
            <span className="modal__count">{done} / {ACHIEVEMENTS.length}</span>
          </h2>
          <button className="modal__close" onClick={onClose} aria-label="Закрыть">✕</button>
        </header>

        <ul className="ach-list">
          {ACHIEVEMENTS.map((a) => {
            const got = have.has(a.id);
            return (
              <li key={a.id} className={`ach ${got ? 'ach--got' : ''}`}>
                <span className="ach__emoji" aria-hidden="true">{got ? a.emoji : '🔒'}</span>
                <span className="ach__body">
                  <span className="ach__name">{a.name}</span>
                  <span className="ach__desc">{a.desc}</span>
                </span>
                {got && <span className="ach__check" aria-label="Получено">✓</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
