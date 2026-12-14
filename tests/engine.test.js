// รัน: node tests/engine.test.js
const assert = require('assert');
const G = require('../js/game.js');
const { TILES, MISSIONS, GIFTS, FATES } = require('../js/data.js');

assert.strictEqual(TILES.length, 36);
assert.deepStrictEqual([0, 9, 18, 27].map((i) => TILES[i].type), ['go', 'dish', 'park', 'goto']);
assert.strictEqual(TILES.filter((t) => t.type === 'prop').length, 24);
assert.strictEqual(GIFTS.length, 16);
assert.strictEqual(FATES.length, 16);
assert.strictEqual(MISSIONS.length, 20);

const two = [{ name: 'ก' }, { name: 'ข' }];

// ซื้อและจ่ายค่าเยี่ยมชม
let s = G.newGame(two);
G.roll(s, [1, 2]);
assert.strictEqual(s.phase, 'buy');
G.buy(s);
assert.strictEqual(s.players[0].cash, 2000 - TILES[3].price);
G.endTurn(s);
G.roll(s, [1, 2]);
assert.ok(s.players[1].cash < 2000);

// ห้องล้างจาน
s = G.newGame(two);
s.players[0].pos = 24;
G.roll(s, [1, 2]);
assert.strictEqual(s.players[0].pos, 9);
assert.strictEqual(s.players[0].jail, 1);

// จำลองเกมเต็ม
let turnsTotal = 0;
const reasons = {};
const N = 3000;
for (let g = 0; g < N; g++) {
  s = G.newGame(Array.from({ length: 2 + (g % 5) }, (_, i) => ({ name: 'P' + i })));
  let steps = 0;
  while (s.phase !== 'over') {
    assert.ok(++steps < 5000, 'เกมไม่จบ');
    if (s.phase === 'roll') {
      if (G.cur(s).jail && Math.random() < 0.3) G.leaveDish(s, 'sing');
      G.roll(s);
      turnsTotal++;
    } else if (s.phase === 'buy') (G.cur(s).cash - TILES[G.cur(s).pos].price > 200 ? G.buy(s) : G.skip(s));
    else if (s.phase === 'upgrade') G.upgrade(s);
    else if (s.phase === 'card' || s.phase === 'mission') G.resolveCard(s, { success: Math.random() < 0.8, target: 0 });
    else G.endTurn(s);
    for (const p of s.players) assert.ok(p.cash >= 0 && Number.isFinite(p.cash));
  }
  const key = s.reason.includes('รอบ') ? 'rounds' : 'target';
  reasons[key] = (reasons[key] || 0) + 1;
}
console.log('ผ่านทั้งหมด', { เกม: N, ทอยเฉลี่ย: Math.round(turnsTotal / N), จบด้วย: reasons });
