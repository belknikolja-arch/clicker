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
  SAVE_KEY,
  costOf,
  cpsOf,
  clickPowerOf,
  activeBuffs,
  affordableCount,
  bulkCostOf,
  clickMultOf,
  cpsMultOf,
  fmt,
  freshGame,
  lumpGain,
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

test('costOf: цена растёт на 15% за каждую покупку', () => {
  assert.equal(costOf(cursor, 0), 15);
  assert.equal(costOf(cursor, 1), Math.ceil(15 * 1.15));
  assert.ok(costOf(cursor, 10) > costOf(cursor, 1));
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
