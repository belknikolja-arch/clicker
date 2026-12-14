/**
 * Тесты игровой логики (node:test, без зависимостей).
 * Запуск: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

// В Node нет DOM localStorage — подменяем простой заглушкой
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

import {
  BUILDINGS,
  CLICK_UPGRADES,
  SAVE_KEY,
  ascend,
  ascendProgress,
  ascendThreshold,
  ascensionsAvailable,
  costOf,
  cpsOf,
  tierMultOf,
  tierOf,
  toNextTier,
  clickPowerOf,
  activeBuffs,
  affordableCount,
  bulkCostOf,
  clickMultOf,
  cpsMultOf,
  fmt,
  freshGame,
  lumpGain,
  newAchievements,
  prestigeBonusOf,
  rollGoldenEffect,
  loadGame,
  saveGame,
} from '../client/src/game.js';

const cursor = BUILDINGS.find((b) => b.id === 'cursor');

test('fmt: малые числа', () => {
  assert.equal(fmt(0), '0');
  assert.equal(fmt(950), '950');
  assert.equal(fmt(0.5), '0,5');
  assert.equal(fmt(NaN), '0');
  assert.equal(fmt(Infinity), '0');
});

test('fmt: округление не даёт «1000 K»', () => {
  assert.equal(fmt(999999), '1,00 M');
  assert.equal(fmt(9999), '10,0 K');
  assert.equal(fmt(1234), '1,23 K');
  assert.equal(fmt(5_600_000), '5,60 M');
});

test('fmt: единицы растут дальше Qa', () => {
  assert.equal(fmt(1e18), '1,00 Qi');
  assert.equal(fmt(1e21), '1,00 Sx');
});

test('costOf: цена растёт на 14% за каждую покупку', () => {
  assert.equal(costOf(cursor, 0), 15);
  assert.equal(costOf(cursor, 1), Math.ceil(15 * 1.14));
  assert.ok(costOf(cursor, 10) > costOf(cursor, 1));
});

test('тиры: каждые 20 штук утраивают доход', () => {
  assert.equal(tierOf(0), 0);
  assert.equal(tierOf(19), 0);
  assert.equal(tierOf(20), 1);
  assert.equal(tierOf(40), 2);
  assert.equal(tierMultOf(0), 1);
  assert.equal(tierMultOf(19), 1);
  assert.equal(tierMultOf(20), 3);
  assert.equal(tierMultOf(40), 9);
  assert.equal(tierMultOf(60), 27);

  // 20 бабушек: 20 * 1/сек * ×3 = 60/сек
  assert.equal(cpsOf({ grandma: 20 }), 60);
  assert.equal(cpsOf({ grandma: 19 }), 19);
  // тир считается по каждой постройке отдельно
  assert.equal(cpsOf({ cursor: 20, grandma: 20 }), 20 * 0.1 * 3 + 60);
  assert.equal(toNextTier(0), 20);
  assert.equal(toNextTier(19), 1);
  assert.equal(toNextTier(20), 20);
});

test('cpsOf и clickPowerOf', () => {
  assert.equal(cpsOf({}), 0);
  assert.equal(cpsOf({ cursor: 10, grandma: 2 }), 3);
  assert.equal(clickPowerOf([]), 1);
  assert.equal(clickPowerOf(['finger', 'laser']), 6);
  assert.equal(clickPowerOf(['bogus']), 1);
});

test('loadGame: нет сохранения — новая игра', () => {
  store.clear();
  const { state, offlineGain } = loadGame();
  assert.deepEqual(state, freshGame());
  assert.equal(offlineGain, 0);
});

test('loadGame: битое сохранение не ломает игру', () => {
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({
    cookies: 'evil',
    total: 'x',
    clicks: -5,
    counts: { cursor: '5', hacker: 999 },
    upgrades: 'finger',
    savedAt: 'tomorrow',
  }));
  const { state } = loadGame();
  assert.equal(state.cookies, 0);
  assert.equal(state.total, 0);
  assert.equal(state.clicks, 0);
  assert.deepEqual(state.counts, {});
  assert.deepEqual(state.upgrades, []);
});

test('loadGame: отрицательные значения обнуляются', () => {
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({
    cookies: -50, total: -10, clicks: 0,
    counts: { cursor: -3 }, upgrades: [], savedAt: Date.now(),
  }));
  const { state } = loadGame();
  assert.equal(state.cookies, 0);
  assert.deepEqual(state.counts, {});
});

test('loadGame: будущее savedAt не даёт отрицательный доход', () => {
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({
    cookies: 100, total: 100, clicks: 0,
    counts: { cursor: 10 }, upgrades: [],
    savedAt: Date.now() + 86_400_000,
  }));
  const { state, offlineGain } = loadGame();
  assert.equal(offlineGain, 0);
  assert.equal(state.cookies, 100);
});

test('loadGame: офлайн-доход капает 8 часами', () => {
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({
    cookies: 0, total: 0, clicks: 0,
    counts: { grandma: 1 }, upgrades: [], // 1/сек
    savedAt: Date.now() - 24 * 3600_000,
  }));
  const { state, offlineGain } = loadGame();
  assert.equal(offlineGain, 8 * 3600);
  assert.equal(state.cookies, 8 * 3600);
});

test('saveGame/loadGame: круговой путь', () => {
  store.clear();
  saveGame({ ...freshGame(), cookies: 42, total: 100, clicks: 7, counts: { cursor: 2 } });
  const { state, offlineGain } = loadGame();
  assert.equal(state.cookies, 42);
  assert.equal(state.total, 100);
  assert.equal(state.clicks, 7);
  assert.deepEqual(state.counts, { cursor: 2 });
  assert.equal(offlineGain, 0); // только что сохранено
});

/* ---------- 1.2.0: покупка пачками и золотые печенья ---------- */

test('bulkCostOf: сумма цен с ростом 15%', () => {
  assert.equal(bulkCostOf(cursor, 0, 1), costOf(cursor, 0));
  assert.equal(
    bulkCostOf(cursor, 0, 3),
    costOf(cursor, 0) + costOf(cursor, 1) + costOf(cursor, 2),
  );
  assert.equal(bulkCostOf(cursor, 0, 0), 0);
  assert.ok(bulkCostOf(cursor, 5, 10) > 10 * costOf(cursor, 5) / 10);
});

test('affordableCount: сколько влезает на текущее печенье', () => {
  assert.equal(affordableCount(cursor, 0, 0), 0);
  assert.equal(affordableCount(cursor, 0, 14), 0);
  assert.equal(affordableCount(cursor, 0, 15), 1);
  const all = bulkCostOf(cursor, 0, 5);
  assert.equal(affordableCount(cursor, 0, all), 5);
  assert.equal(affordableCount(cursor, 0, all - 1), 4);
  // не больше лимита
  assert.equal(affordableCount(cursor, 0, 1e12, 100), 100);
});

test('rollGoldenEffect: уважает веса и границы random', () => {
  assert.equal(rollGoldenEffect(() => 0).id, 'lump');        // первый по порядку
  assert.equal(rollGoldenEffect(() => 0.999999).id, 'fingers'); // последний
  assert.equal(rollGoldenEffect(() => 0.5).id, 'frenzy');
  // сумма весов 100: 0..40 lump, 40..75 frenzy, 75..100 fingers
  assert.equal(rollGoldenEffect(() => 0.39).id, 'lump');
  assert.equal(rollGoldenEffect(() => 0.41).id, 'frenzy');
  assert.equal(rollGoldenEffect(() => 0.74).id, 'frenzy');
  assert.equal(rollGoldenEffect(() => 0.76).id, 'fingers');
});

test('lumpGain: награда заметна и в начале игры', () => {
  assert.equal(lumpGain(0, 1), 25);          // минимум 25
  assert.equal(lumpGain(10, 1), 925);        // 900 + 25
  assert.ok(lumpGain(1000, 5) > 1000 * 60);  // масштабируется с доходом
});

test('activeBuffs: истёкшие бонусы отбрасываются', () => {
  const now = 1000;
  const buffs = [
    { kind: 'cps', mult: 7, until: now + 500 },
    { kind: 'cps', mult: 2, until: now - 1 },   // истёк
    { kind: 'click', mult: 10, until: now + 500 },
  ];
  assert.equal(activeBuffs(buffs, now).length, 2);
  assert.equal(cpsMultOf(buffs, now), 7);
  assert.equal(clickMultOf(buffs, now), 10);
  assert.equal(cpsMultOf([], now), 1);        // без бонусов — множитель 1
  assert.equal(cpsMultOf(buffs, now + 10_000), 1); // всё истекло
});

test('cpsMultOf: множители разных бонусов перемножаются', () => {
  const now = Date.now();
  const buffs = [
    { kind: 'cps', mult: 7, until: now + 1000 },
    { kind: 'cps', mult: 2, until: now + 1000 },
  ];
  assert.equal(cpsMultOf(buffs, now), 14);
});

test('loadGame: старые сохранения получают goldenCaught = 0', () => {
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({
    cookies: 5, total: 5, clicks: 1, counts: {}, upgrades: [], savedAt: Date.now(),
  }));
  const { state } = loadGame();
  assert.equal(state.goldenCaught, 0);
});

test('loadGame: goldenCaught валидируется', () => {
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({
    cookies: 0, total: 0, clicks: 0, goldenCaught: -7,
    counts: {}, upgrades: [], savedAt: Date.now(),
  }));
  assert.equal(loadGame().state.goldenCaught, 0);

  store.clear();
  store.set(SAVE_KEY, JSON.stringify({
    cookies: 0, total: 0, clicks: 0, goldenCaught: 3,
    counts: {}, upgrades: [], savedAt: Date.now(),
  }));
  assert.equal(loadGame().state.goldenCaught, 3);
});

test('saveGame/loadGame: goldenCaught переживает сохранение', () => {
  store.clear();
  saveGame({ ...freshGame(), goldenCaught: 12 });
  assert.equal(loadGame().state.goldenCaught, 12);
});

/* ---------- 1.3.0: достижения и престиж ---------- */

test('dedication: достижения не дублируются и уважают unlocked', () => {
  const g = freshGame();
  assert.equal(newAchievements(g, []).length, 0);
  const after = newAchievements({ ...g, clicks: 100 }, []);
  assert.deepEqual(after.map((a) => a.id), ['first_click', 'clicks_100']);
  assert.deepEqual(newAchievements({ ...g, clicks: 100 }, ['first_click', 'clicks_100']), []);
});

test('достижения: постройки, улучшения, золотые', () => {
  const g = freshGame();
  assert.ok(newAchievements({ ...g, counts: { cursor: 1 } }, []).some((a) => a.id === 'first_bld'));
  assert.ok(newAchievements({ ...g, upgrades: ['finger'] }, []).some((a) => a.id === 'first_upgrade'));
  assert.ok(newAchievements({ ...g, goldenCaught: 10 }, []).some((a) => a.id === 'golden_10'));
  const all = Object.fromEntries(BUILDINGS.map((b) => [b.id, 1]));
  assert.ok(newAchievements({ ...g, counts: all }, []).some((a) => a.id === 'all_buildings'));
  const allUp = CLICK_UPGRADES.map((u) => u.id);
  assert.ok(newAchievements({ ...g, upgrades: allUp }, []).some((a) => a.id === 'all_upgrades'));
});

test('достижение «Конвейер» учитывает бонус престижа', () => {
  const g = { ...freshGame(), counts: { portal: 1 } }; // 7800/сек
  assert.ok(newAchievements(g, []).some((a) => a.id === 'cps_1k'));
  assert.ok(!newAchievements(g, []).some((a) => a.id === 'cps_1m'));
});

test('achievements переживают сохранение и валидируются', () => {
  store.clear();
  saveGame({ ...freshGame(), achievements: ['first_click', 'bogus', 'first_click'] });
  assert.deepEqual(loadGame().state.achievements, ['first_click']);

  store.clear();
  store.set(SAVE_KEY, JSON.stringify({ achievements: 'evil', cookies: 0, total: 0, clicks: 0 }));
  assert.deepEqual(loadGame().state.achievements, []);
});

test('престиж: порог и доступность вознесения', () => {
  const g = freshGame();
  assert.equal(ascendThreshold(0), 3e7);
  assert.equal(ascendThreshold(1), 1.2e8);   // каждый уровень в 4 раза дороже
  assert.equal(ascendThreshold(2), 4.8e8);
  assert.equal(ascensionsAvailable({ ...g, total: 29e6 }), 0);
  assert.equal(ascensionsAvailable({ ...g, total: 3e7 }), 1);
  assert.equal(ascensionsAvailable({ ...g, total: 3e7, prestige: 1 }), 0); // уже вознёсся
});

test('престиж: бонус растёт на 25% за уровень', () => {
  assert.equal(prestigeBonusOf(0), 1);
  assert.equal(prestigeBonusOf(1), 1.25);
  assert.equal(prestigeBonusOf(4), 2);
});

test('ascend сбрасывает прогресс, но сохраняет достижения и уровень', () => {
  const before = {
    ...freshGame(), cookies: 5e7, total: 1.2e8, clicks: 900,
    counts: { grandma: 20 }, upgrades: ['finger'], goldenCaught: 4,
    achievements: ['first_click', 'clicks_100'],
  };
  const after = ascend(before);
  assert.equal(after.prestige, 1);
  assert.equal(after.total, 0);          // порог считается от «всего испечено» — сброс
  assert.equal(after.clicks, 0);
  assert.deepEqual(after.counts, {});
  assert.deepEqual(after.upgrades, []);
  assert.deepEqual(after.achievements, ['first_click', 'clicks_100']);
  assert.equal(prestigeBonusOf(after.prestige), 1.25);
});

test('ascend без достаточного прогресса ничего не меняет', () => {
  const g = { ...freshGame(), total: 100, clicks: 5 };
  assert.equal(ascend(g), g);
});

test('престиж валидируется в сохранении', () => {
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({ prestige: -3, cookies: 0, total: 0, clicks: 0 }));
  assert.equal(loadGame().state.prestige, 0);
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({ prestige: 2.9, cookies: 0, total: 0, clicks: 0 }));
  assert.equal(loadGame().state.prestige, 2);
});

test('ascendProgress: 0..1', () => {
  assert.equal(ascendProgress(freshGame()), 0);
  assert.equal(ascendProgress({ ...freshGame(), total: 1.5e7 }), 0.5);
  assert.equal(ascendProgress({ ...freshGame(), total: 5e9 }), 1); // не больше 1
});
