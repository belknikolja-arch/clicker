/**
 * Игровая логика «Печенько-кликера»:
 * постройки, улучшения, золотые печенья, форматирование чисел,
 * сохранение и офлайн-доход.
 */

export const COST_GROWTH = 1.15;      // рост цены постройки за каждую купленную
export const OFFLINE_CAP_H = 8;       // максимум офлайн-дохода — 8 часов
export const SAVE_KEY = 'clicker-save-v1';

/** Постройки — пассивный доход в секунду */
export const BUILDINGS = [
  { id: 'cursor',  emoji: '🖱️', name: 'Курсор',  desc: 'Щёлкает вместо вас',        baseCost: 15,       cps: 0.1 },
  { id: 'grandma', emoji: '👵', name: 'Бабушка', desc: 'Печёт с любовью',           baseCost: 100,      cps: 1 },
  { id: 'farm',    emoji: '🌾', name: 'Ферма',   desc: 'Поля печеневого злака',     baseCost: 1_100,    cps: 8 },
  { id: 'mine',    emoji: '⛏️', name: 'Шахта',   desc: 'Добывает печеневую руду',   baseCost: 12_000,   cps: 47 },
  { id: 'factory', emoji: '🏭', name: 'Завод',   desc: 'Конвейер свежего печенья',  baseCost: 130_000,  cps: 260 },
  { id: 'bank',    emoji: '🏦', name: 'Банк',    desc: 'Вклады под честное слово',  baseCost: 1_400_000, cps: 1_400 },
  { id: 'portal',  emoji: '🌀', name: 'Портал',  desc: 'Печенье из других миров',   baseCost: 20_000_000, cps: 7_800 },
];

/** Улучшения — множители к силе клика */
export const CLICK_UPGRADES = [
  { id: 'finger',  emoji: '👆', name: 'Крепкий палец',      desc: 'Сила клика ×2', cost: 100,        mult: 2 },
  { id: 'knuckle', emoji: '🥊', name: 'Кастет',             desc: 'Сила клика ×2', cost: 2_500,      mult: 2 },
  { id: 'hammer',  emoji: '🔨', name: 'Печной молоток',     desc: 'Сила клика ×2', cost: 50_000,     mult: 2 },
  { id: 'tractor', emoji: '🚜', name: 'Трактор',            desc: 'Сила клика ×2', cost: 1_000_000,  mult: 2 },
  { id: 'laser',   emoji: '🔫', name: 'Космический лазер',  desc: 'Сила клика ×3', cost: 50_000_000, mult: 3 },
];

/** Цена следующей постройки этого типа */
export const costOf = (building, owned) =>
  Math.ceil(building.baseCost * COST_GROWTH ** owned);

/** Суммарная цена покупки нескольких построек подряд */
export function bulkCostOf(building, owned, count) {
  let sum = 0;
  for (let i = 0; i < count; i++) sum += costOf(building, owned + i);
  return sum;
}

/** Сколько построек можно купить на текущее печенье (не больше limit) */
export function affordableCount(building, owned, cookies, limit = 100) {
  let left = cookies;
  let n = 0;
  while (n < limit) {
    const price = costOf(building, owned + n);
    if (price > left) break;
    left -= price;
    n++;
  }
  return n;
}

/** Доход в секунду для набора построек (без бонусов) */
export const cpsOf = (counts) =>
  BUILDINGS.reduce((sum, b) => sum + (counts[b.id] ?? 0) * b.cps, 0);

/** Сила клика для купленных улучшений (без бонусов) */
export const clickPowerOf = (upgrades) =>
  CLICK_UPGRADES.reduce((mult, u) => (upgrades.includes(u.id) ? mult * u.mult : mult), 1);

export const freshGame = () => ({
  cookies: 0,
  total: 0,
  clicks: 0,
  goldenCaught: 0,
  counts: {},
  upgrades: [],
});

/* ---------- Золотые печенья ---------- */

export const GOLDEN_LIFETIME_MS = 13_000;                 // сколько висит на экране
export const GOLDEN_MIN_DELAY_MS = 60_000;
export const GOLDEN_MAX_DELAY_MS = 120_000;

/**
 * Эффекты золотого печенья. `kind` — временный бонус (множитель на время),
 * без `kind` — мгновенная разовая награда.
 */
export const GOLDEN_EFFECTS = [
  {
    id: 'lump', emoji: '💰', name: 'Печенечный дождь',
    desc: 'Мгновенная гора печенья', weight: 40,
  },
  {
    id: 'frenzy', emoji: '🔥', name: 'Печенечный шторм',
    desc: '×7 дохода на 15 сек', weight: 35,
    kind: 'cps', mult: 7, durationMs: 15_000,
  },
  {
    id: 'fingers', emoji: '⚡', name: 'Пальцы-молнии',
    desc: '×10 силы клика на 13 сек', weight: 25,
    kind: 'click', mult: 10, durationMs: 13_000,
  },
];

/** Выбирает эффект по весам; random подменяется в тестах */
export function rollGoldenEffect(random = Math.random) {
  const total = GOLDEN_EFFECTS.reduce((s, e) => s + e.weight, 0);
  let roll = random() * total;
  for (const effect of GOLDEN_EFFECTS) {
    roll -= effect.weight;
    if (roll < 0) return effect;
  }
  return GOLDEN_EFFECTS[GOLDEN_EFFECTS.length - 1];
}

/** Награда «печенечного дождя»: в начале игры тоже ощутима (не меньше 25) */
export const lumpGain = (cps, clickPower) =>
  Math.max(25, Math.floor(cps * 90 + clickPower * 25));

/** Активные бонусы (истёкшие отбрасываются) */
export const activeBuffs = (buffs = [], now = Date.now()) =>
  buffs.filter((b) => b.until > now);

const multOf = (buffs, kind, now) =>
  activeBuffs(buffs, now)
    .filter((b) => b.kind === kind)
    .reduce((m, b) => m * b.mult, 1);

/** Множитель пассивного дохода от бонусов */
export const cpsMultOf = (buffs = [], now = Date.now()) => multOf(buffs, 'cps', now);

/** Множитель силы клика от бонусов */
export const clickMultOf = (buffs = [], now = Date.now()) => multOf(buffs, 'click', now);

/* ---------- Сохранения ---------- */

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const nonNegative = (v) => (isFiniteNumber(v) && v >= 0 ? v : 0);

/**
 * Приводит сохранённые данные к корректному виду.
 * localStorage может содержать что угодно (ручная правка, битый JSON,
 * старая схема) — невалидные значения отбрасываются, а не ломают игру.
 * Новые поля (например goldenCaught) в старых сохранениях просто получают 0.
 */
function sanitizeState(saved) {
  const state = freshGame();
  if (!saved || typeof saved !== 'object') return state;

  state.cookies = nonNegative(saved.cookies);
  state.total = Math.max(nonNegative(saved.total), state.cookies);
  state.clicks = Math.floor(nonNegative(saved.clicks));
  state.goldenCaught = Math.floor(nonNegative(saved.goldenCaught));

  const counts = {};
  if (saved.counts && typeof saved.counts === 'object') {
    for (const b of BUILDINGS) {
      const n = saved.counts[b.id];
      if (isFiniteNumber(n) && n > 0) counts[b.id] = Math.floor(n);
    }
  }
  state.counts = counts;

  const known = new Set(CLICK_UPGRADES.map((u) => u.id));
  state.upgrades = Array.isArray(saved.upgrades)
    ? [...new Set(saved.upgrades.filter((id) => known.has(id)))]
    : [];

  return state;
}

/**
 * Загружает сохранение и начисляет офлайн-доход.
 * Возвращает { state, offlineGain }.
 */
export function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { state: freshGame(), offlineGain: 0 };

    const saved = JSON.parse(raw);
    const state = sanitizeState(saved);

    const savedAt = isFiniteNumber(saved?.savedAt) ? saved.savedAt : Date.now();
    const elapsedSec = Math.min(
      Math.max((Date.now() - savedAt) / 1000, 0),
      OFFLINE_CAP_H * 3600,
    );
    const offlineGain = Math.floor(cpsOf(state.counts) * elapsedSec);
    if (offlineGain > 0) {
      state.cookies += offlineGain;
      state.total += offlineGain;
    }
    return { state, offlineGain };
  } catch {
    return { state: freshGame(), offlineGain: 0 };
  }
}

export function saveGame(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...state, savedAt: Date.now() }));
  } catch {
    /* приватный режим и т.п. — просто играем без сохранения */
  }
}

/** Красивые числа: 950 → «950», 1 234 → «1,23 K», 5,6 млн → «5,60 M» */
export function fmt(n) {
  if (!Number.isFinite(n)) return '0';
  if (n < 1000) {
    return n < 10 && n % 1 !== 0
      ? n.toFixed(1).replace('.', ',')
      : Math.floor(n).toLocaleString('ru-RU');
  }
  const UNITS = ['K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  let v = n;
  let i = -1;
  while (v >= 1000 && i < UNITS.length - 1) {
    v /= 1000;
    i++;
  }
  let digits = v < 10 ? 2 : v < 100 ? 1 : 0;
  let rounded = Number(v.toFixed(digits));
  // округление перешло через 1000 (999 999 → 1000 K) — повышаем единицу
  if (rounded >= 1000 && i < UNITS.length - 1) {
    v = rounded / 1000;
    i++;
    digits = v < 10 ? 2 : v < 100 ? 1 : 0;
    rounded = Number(v.toFixed(digits));
  }
  // после округления знаков может понадобиться меньше (9,99 → 10,0)
  if (rounded >= 100) digits = 0;
  else if (rounded >= 10) digits = Math.min(digits, 1);
  return `${rounded.toFixed(digits).replace('.', ',')} ${UNITS[i]}`;
}
