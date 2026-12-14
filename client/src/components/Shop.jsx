import {
  BUILDINGS, CLICK_UPGRADES, affordableCount, bulkCostOf, costOf, fmt,
  tierMultOf, tierOf, toNextTier,
} from '../game';
import AscendPanel from './AscendPanel';

/** Режимы покупки: сколько построек берём за одно нажатие */
const AMOUNTS = [
  { id: 1, label: '×1', hint: 'Покупать по одной' },
  { id: 10, label: '×10', hint: 'Пакетом до 10 штук (сколько влезет)' },
  { id: 'max', label: 'Макс', hint: 'Купить максимум на текущее печенье' },
];

/** Карточка постройки: покупается кликом по всей карточке */
function BuildingCard({ building, owned, cookies, buyAmount, onBuy }) {
  const single = costOf(building, owned);

  // для ×10/Макс показываем реальную цену и количество, которое получится купить
  let count = 1;
  let price = single;
  if (buyAmount !== 1) {
    count = affordableCount(building, owned, cookies);
    if (buyAmount === 10) count = Math.min(10, count);
    price = count > 0 ? bulkCostOf(building, owned, count) : costOf(building, owned);
  }

  const canBuy = cookies >= price && count > 0;
  const perSec = building.cps * count;
  // тиры: 20-я постройка утраивает доход — показываем, сколько осталось
  const tierMult = tierMultOf(owned);
  const tierLeft = toNextTier(owned);

  return (
    <button
      className={`card ${canBuy ? 'card--can' : ''}`}
      disabled={!canBuy}
      onClick={() => onBuy(building.id, buyAmount)}
      title={building.desc}
    >
      <span className="card__emoji" aria-hidden="true">{building.emoji}</span>
      <span className="card__body">
        <span className="card__name">{building.name}</span>
        <span className="card__desc">
          +{(perSec % 1 === 0 ? perSec : perSec.toFixed(1)).toLocaleString('ru-RU')} /сек
          {count > 1 && <span className="card__bulk"> ×{count}</span>}
        </span>
        {owned > 0 && (
          <span className="card__tier">
            {tierMult > 1 && <span className="card__tier-on">×{tierMult}</span>}
            {' '}до ×{(tierMult * 3).toLocaleString('ru-RU')} ещё {tierLeft}
          </span>
        )}
      </span>
      <span className="card__side">
        <span className="card__cost">{fmt(price)} 🍪</span>
        <span className="card__owned">{owned > 0 && `всего ${owned}`}</span>
      </span>
    </button>
  );
}

/** Карточка улучшения силы клика */
function UpgradeCard({ upgrade, cookies, onBuy }) {
  const canBuy = cookies >= upgrade.cost;
  return (
    <button
      className={`card card--upgrade ${canBuy ? 'card--can' : ''}`}
      disabled={!canBuy}
      onClick={() => onBuy(upgrade.id)}
      title={upgrade.desc}
    >
      <span className="card__emoji" aria-hidden="true">{upgrade.emoji}</span>
      <span className="card__body">
        <span className="card__name">{upgrade.name}</span>
        <span className="card__desc">{upgrade.desc}</span>
      </span>
      <span className="card__side">
        <span className="card__cost">{fmt(upgrade.cost)} 🍪</span>
      </span>
    </button>
  );
}

/** Магазин: улучшения клика + постройки с пассивным доходом */
export default function Shop({
  cookies, counts, upgrades, buyAmount, onChangeBuyAmount, onBuyBuilding, onBuyUpgrade,
  game, onAscend,
}) {
  // показываем все ещё не купленные улучшения — можно копить на дорогое
  const visibleUpgrades = CLICK_UPGRADES.filter((u) => !upgrades.includes(u.id));

  return (
    <aside className="shop">
      <h2 className="shop__title">🛒 Магазин</h2>

      {visibleUpgrades.length > 0 && (
        <>
          <div className="shop__section">Улучшения клика</div>
          {visibleUpgrades.map((u) => (
            <UpgradeCard key={u.id} upgrade={u} cookies={cookies} onBuy={onBuyUpgrade} />
          ))}
        </>
      )}

      <div className="shop__section shop__section--row">
        <span>Постройки</span>
        <span className="amounts" role="group" aria-label="Сколько покупать">
          {AMOUNTS.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`amount ${buyAmount === a.id ? 'amount--on' : ''}`}
              onClick={() => onChangeBuyAmount(a.id)}
              title={a.hint}
              aria-pressed={buyAmount === a.id}
            >
              {a.label}
            </button>
          ))}
        </span>
      </div>

      {BUILDINGS.map((b) => (
        <BuildingCard
          key={b.id}
          building={b}
          owned={counts[b.id] ?? 0}
          cookies={cookies}
          buyAmount={buyAmount}
          onBuy={onBuyBuilding}
        />
      ))}

      {game && (
        <>
          <div className="shop__section">Мета-прогресс</div>
          <AscendPanel game={game} onAscend={onAscend} />
        </>
      )}

      <p className="shop__hint">
        Каждые <strong>20 одинаковых построек</strong> утраивают их доход, а цены растут на 14%
        с каждой покупкой. Ловите <strong>золотые печенья</strong> 🍪 — они дают ×7 дохода,
        ×10 к клику или гору печенья. Прогресс сохраняется сам, офлайн-доход капает до 8 часов 😉
      </p>
    </aside>
  );
}
