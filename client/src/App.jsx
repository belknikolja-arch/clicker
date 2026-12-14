import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GITHUB_URL } from './config';
import {
  BUILDINGS,
  CLICK_UPGRADES,
  GOLDEN_LIFETIME_MS,
  GOLDEN_MAX_DELAY_MS,
  GOLDEN_MIN_DELAY_MS,
  SAVE_KEY,
  ACHIEVEMENTS,
  ascend,
  ascensionsAvailable,
  activeBuffs,
  affordableCount,
  bulkCostOf,
  clickMultOf,
  clickPowerOf,
  costOf,
  cpsMultOf,
  cpsOf,
  freshGame,
  loadGame,
  lumpGain,
  newAchievements,
  prestigeBonusOf,
  rollGoldenEffect,
  saveGame,
} from './game';
import Cookie from './components/Cookie';
import Shop from './components/Shop';
import GoldenCookie from './components/GoldenCookie';
import BuffBar from './components/BuffBar';
import AscendPanel from './components/AscendPanel';
import AchievementsModal from './components/AchievementsModal';

const TICK_MS = 100;        // игровой цикл — 10 раз в секунду
const AUTOSAVE_MS = 5_000;  // автосохранение

/** Размер скидки «×10» — сколько максимум покупается одним нажатием */
const BULK_MAX = 100;
/** Сколько висит уведомление о достижении */
const ACH_TOAST_MS = 4_000;

export default function App() {
  // ленивая загрузка: loadGame читает localStorage один раз, а не на каждый рендер
  const [initial] = useState(loadGame);
  const [game, setGame] = useState(initial.state);
  const [offlineGain, setOfflineGain] = useState(initial.offlineGain);

  /* Временные бонусы от золотых печений */
  const [buffs, setBuffs] = useState([]);
  const buffsRef = useRef(buffs);
  buffsRef.current = buffs;

  /* Видимое золотое печенье: { id, effect, x, y } или null */
  const [golden, setGolden] = useState(null);
  /* Запуск следующего золотого печенья из обработчика ловли */
  const scheduleNextGolden = useRef(() => {});

  const [buyAmount, setBuyAmount] = useState(1);
  const [showAchievements, setShowAchievements] = useState(false);
  /* Очередь всплывающих уведомлений о достижениях */
  const [achToasts, setAchToasts] = useState([]);

  const prestigeMult = prestigeBonusOf(game.prestige);
  const baseCps = useMemo(() => cpsOf(game.counts) * prestigeMult, [game.counts, prestigeMult]);
  const baseClickPower = useMemo(() => clickPowerOf(game.upgrades), [game.upgrades]);
  const buildingCount = useMemo(
    () => Object.values(game.counts).reduce((s, n) => s + n, 0),
    [game.counts],
  );

  /* Производные значения в рефах, чтобы игровой цикл не пересоздавался */
  const baseCpsRef = useRef(baseCps);
  baseCpsRef.current = baseCps;
  const gameRef = useRef(game);
  gameRef.current = game;

  /* Игровой цикл: пассивный доход с учётом множителей */
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const gain = baseCpsRef.current * cpsMultOf(buffsRef.current, now) * (TICK_MS / 1000);
      if (!(gain > 0)) return;
      setGame((g) => ({ ...g, cookies: g.cookies + gain, total: g.total + gain }));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);

  /* Достижения: проверяем после каждого изменения состояния */
  useEffect(() => {
    const earned = newAchievements(game, game.achievements ?? []);
    if (earned.length === 0) return;

    setGame((g) => ({
      ...g,
      achievements: [...new Set([...(g.achievements ?? []), ...earned.map((a) => a.id)])],
    }));
    // дедупликация по id: в StrictMode эффект выполняется дважды
    setAchToasts((list) => {
      const shown = new Set(list.map((t) => t.id));
      const add = earned
        .filter((a) => !shown.has(a.id))
        .map((a) => ({ ...a, expiresAt: Date.now() + ACH_TOAST_MS }));
      return add.length ? [...list, ...add] : list;
    });
  }, [game]);

  /* Тосты живут ограниченное время и убираются сами */
  useEffect(() => {
    if (achToasts.length === 0) return undefined;
    const timer = setInterval(() => {
      const now = Date.now();
      setAchToasts((list) => {
        const alive = list.filter((t) => t.expiresAt > now);
        return alive.length === list.length ? list : alive;
      });
    }, 500);
    return () => clearInterval(timer);
  }, [achToasts.length]);

  /* Убираем истёкшие бонусы, чтобы интерфейс не показывал просроченное */
  useEffect(() => {
    if (buffs.length === 0) return;
    const timer = setInterval(() => {
      setBuffs((list) => {
        const alive = activeBuffs(list, Date.now());
        return alive.length === list.length ? list : alive;
      });
    }, 250);
    return () => clearInterval(timer);
  }, [buffs.length]);

  /* Автосохранение + сохранение при уходе со страницы */
  useEffect(() => {
    const timer = setInterval(() => saveGame(gameRef.current), AUTOSAVE_MS);
    const onLeave = () => saveGame(gameRef.current);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', onLeave);
      saveGame(gameRef.current);
    };
  }, []);

  /* Прогресс изменился в другой вкладке — подхватываем */
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== SAVE_KEY) return;
      const { state } = loadGame();
      setGame(state);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /**
   * Планировщик золотых печений: раз в 1–2 минуты появляется в случайном месте.
   * Если его не поймали — исчезает через GOLDEN_LIFETIME_MS и появляется следующее.
   * Пойманное печенье отменяет оба таймера, поэтому следующий раунд запускается
   * из handleGolden через scheduleNextGolden.
   */
  useEffect(() => {
    let spawnTimer = null;
    let lifetimeTimer = null;
    let cancelled = false;

    const spawn = () => {
      spawnTimer = null;
      if (cancelled) return;
      setGolden({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        effect: rollGoldenEffect(),
        x: 8 + Math.random() * 78,   // % от ширины экрана
        y: 14 + Math.random() * 62,  // % от высоты экрана
      });
      // не поймали — исчезает и планируется следующее
      lifetimeTimer = setTimeout(() => {
        lifetimeTimer = null;
        if (cancelled) return;
        setGolden(null);
        scheduleNextGolden.current();
      }, GOLDEN_LIFETIME_MS);
    };

    scheduleNextGolden.current = () => {
      if (cancelled) return;
      clearTimeout(spawnTimer);
      clearTimeout(lifetimeTimer);
      const delay = GOLDEN_MIN_DELAY_MS
        + Math.random() * (GOLDEN_MAX_DELAY_MS - GOLDEN_MIN_DELAY_MS);
      spawnTimer = setTimeout(spawn, delay);
    };

    scheduleNextGolden.current();
    return () => {
      cancelled = true;
      clearTimeout(spawnTimer);
      clearTimeout(lifetimeTimer);
    };
  }, []);

  /* Поймали золотое печенье */
  const handleGolden = useCallback(() => {
    if (!golden) return;
    const { effect } = golden;
    setGolden(null);
    scheduleNextGolden.current(); // поймали — сразу планируем следующее

    const now = Date.now();
    if (effect.kind) {
      // временный бонус: складывается с другими и не отменяет их
      setBuffs((list) => [...activeBuffs(list, now), {
        id: `${effect.id}-${now}`,
        kind: effect.kind,
        mult: effect.mult,
        name: effect.name,
        emoji: effect.emoji,
        durationMs: effect.durationMs,
        until: now + effect.durationMs,
      }]);
      setGame((g) => ({ ...g, goldenCaught: g.goldenCaught + 1 }));
      return;
    }

    // разовая награда
    const gain = lumpGain(
      baseCpsRef.current * cpsMultOf(buffsRef.current, now),
      clickPowerOf(gameRef.current.upgrades) * clickMultOf(buffsRef.current, now),
    );
    setGame((g) => ({
      ...g,
      cookies: g.cookies + gain,
      total: g.total + gain,
      goldenCaught: g.goldenCaught + 1,
    }));
  }, [golden]);

  /* Клик по печенью */
  const handleClick = useCallback(() => {
    const power = clickPowerOf(gameRef.current.upgrades)
      * clickMultOf(buffsRef.current, Date.now());
    setGame((g) => ({
      ...g,
      cookies: g.cookies + power,
      total: g.total + power,
      clicks: g.clicks + 1,
    }));
  }, []);

  /* Покупка построек: 1 / 10 / макс. (сколько влезает) */
  const handleBuyBuilding = useCallback((id, amount) => {
    setGame((g) => {
      const building = BUILDINGS.find((b) => b.id === id);
      if (!building) return g;
      const owned = g.counts[id] ?? 0;

      let count = 1;
      let price = costOf(building, owned);
      if (amount !== 1) {
        const max = affordableCount(building, owned, g.cookies, BULK_MAX);
        count = amount === 'max' ? max : Math.min(amount, max);
        if (count < 1) return g;
        price = bulkCostOf(building, owned, count);
      } else if (g.cookies < price) {
        return g;
      }

      return {
        ...g,
        cookies: g.cookies - price,
        counts: { ...g.counts, [id]: owned + count },
      };
    });
  }, []);

  /* Покупка улучшения клика */
  const handleBuyUpgrade = useCallback((id) => {
    setGame((g) => {
      const upgrade = CLICK_UPGRADES.find((u) => u.id === id);
      if (!upgrade || g.upgrades.includes(id) || g.cookies < upgrade.cost) return g;
      return {
        ...g,
        cookies: g.cookies - upgrade.cost,
        upgrades: [...g.upgrades, id],
      };
    });
  }, []);

  /* Вознесение: сброс забега ради постоянного бонуса */
  const handleAscend = useCallback(() => {
    const g = gameRef.current;
    if (ascensionsAvailable(g) < 1) return;
    const ok = window.confirm(
      `Вознестись? Печенье, постройки и улучшения сбросятся, `
      + `зато доход вырастет до ×${prestigeBonusOf((g.prestige ?? 0) + 1).toFixed(2).replace('.', ',')} навсегда.`,
    );
    if (!ok) return;
    const next = ascend(g);
    setGame(next);
    setBuffs([]);
    saveGame(next);
  }, []);

  /* Сброс прогресса */
  const handleReset = useCallback(() => {
    if (window.confirm('Сбросить весь прогресс? Это необратимо!')) {
      const fresh = freshGame();
      setGame(fresh);
      setBuffs([]);
      setAchToasts([]);
      saveGame(fresh);
    }
  }, []);

  const now = Date.now();
  const cps = baseCps * cpsMultOf(buffs, now);
  const clickPower = baseClickPower * clickMultOf(buffs, now);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__title">🍪 Печенько-кликер</div>
        <div className="topbar__actions">
          <a className="topbar__link" href={GITHUB_URL} target="_blank" rel="noreferrer">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 2.89-.39c.98 0 1.97.13 2.89.39 2.2-1.49 3.16-1.18 3.16-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.2.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
            GitHub
          </a>
          <button
            className="topbar__ach"
            onClick={() => setShowAchievements(true)}
            title="Достижения"
          >
            🏆 {(game.achievements ?? []).length}/{ACHIEVEMENTS.length}
          </button>
          <button className="topbar__reset" onClick={handleReset} title="Начать заново">
            🔄 Сброс
          </button>
        </div>
      </header>

      <main className="game">
        <Cookie
          cookies={game.cookies}
          total={game.total}
          clicks={game.clicks}
          goldenCaught={game.goldenCaught}
          cps={cps}
          baseCps={baseCps}
          clickPower={clickPower}
          buildingCount={buildingCount}
          onClick={handleClick}
        />
        <Shop
          cookies={game.cookies}
          counts={game.counts}
          upgrades={game.upgrades}
          buyAmount={buyAmount}
          onChangeBuyAmount={setBuyAmount}
          onBuyBuilding={handleBuyBuilding}
          onBuyUpgrade={handleBuyUpgrade}
          game={game}
          onAscend={handleAscend}
        />
      </main>

      <BuffBar buffs={buffs} />

      {achToasts.length > 0 && (
        <div className="ach-toasts" role="status" aria-live="polite">
          {achToasts.map((a) => (
            <div key={a.id} className="ach-toast">
              <span className="ach-toast__emoji" aria-hidden="true">{a.emoji}</span>
              <span className="ach-toast__body">
                <strong>Достижение!</strong>
                <span>{a.name}</span>
              </span>
            </div>
          ))}
        </div>
      )}

      {showAchievements && (
        <AchievementsModal
          unlocked={game.achievements ?? []}
          onClose={() => setShowAchievements(false)}
        />
      )}

      {golden && (
        <GoldenCookie
          key={golden.id}
          x={golden.x}
          y={golden.y}
          effect={golden.effect}
          lifetimeMs={GOLDEN_LIFETIME_MS}
          onClick={handleGolden}
        />
      )}

      {offlineGain > 0 && (
        <div className="toast" role="status">
          <span>🌙 Пока вас не было, испечено: <strong>+{offlineGain.toLocaleString('ru-RU')} 🍪</strong></span>
          <button onClick={() => setOfflineGain(0)} aria-label="Закрыть">✕</button>
        </div>
      )}
    </div>
  );
}
