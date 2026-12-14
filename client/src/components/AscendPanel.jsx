import { ascendProgress, ascendThreshold, fmt, prestigeBonusOf } from '../game';

/**
 * Панель «Вознесения»: показывает уровень престижа, постоянный бонус
 * к доходу и прогресс до следующего вознесения.
 */
export default function AscendPanel({ game, onAscend }) {
  const level = game.prestige ?? 0;
  const bonus = prestigeBonusOf(level);
  const progress = ascendProgress(game);
  const need = ascendThreshold(level);
  const ready = progress >= 1;

  return (
    <section className={`ascend ${ready ? 'ascend--ready' : ''}`}>
      <div className="ascend__head">
        <span className="ascend__emoji" aria-hidden="true">🌈</span>
        <span className="ascend__title">
          <strong>Вознесение</strong>
          <span className="ascend__level">
            уровень {level} · доход ×{bonus.toFixed(2).replace('.', ',')}
          </span>
        </span>
      </div>

      <div className="ascend__bar" aria-hidden="true">
        <span className="ascend__fill" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>

      <p className="ascend__hint">
        {ready
          ? 'Всё готово! Вознесение сбросит печенье и постройки, но даст постоянный +25% к доходу.'
          : <>До вознесения: <strong>{fmt(game.total)}</strong> из {fmt(need)} испечённого за забег</>}
      </p>

      <button
        type="button"
        className="ascend__btn"
        disabled={!ready}
        onClick={onAscend}
        title={ready ? 'Сбросить печенье ради постоянного бонуса' : 'Напеките больше печенья'}
      >
        {ready ? '🌈 Вознестись' : '🌈 Ещё рано'}
      </button>
    </section>
  );
}
