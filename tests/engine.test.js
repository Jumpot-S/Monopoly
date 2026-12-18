// รัน: node tests/engine.test.js
const assert = require('assert');
const G = require('../js/game.js');
const { TILES, LUCKS, FATES } = require('../js/data.js');

assert.strictEqual(TILES.length, 40);
assert.deepStrictEqual([0, 10, 20, 30].map((i) => TILES[i].type), ['go', 'jail', 'park', 'goto']);
assert.strictEqual(TILES.filter((t) => t.type === 'prop').length, 22);
assert.strictEqual(TILES.filter((t) => t.type === 'station').length, 4);
assert.ok(LUCKS.length >= 16 && FATES.length >= 16);

const two = [{ name: 'ก' }, { name: 'ข' }];

// ซื้อ อัปเกรด จ่ายค่าผ่านทาง
let s = G.newGame(two);
G.roll(s, [1, 2]);
assert.strictEqual(s.phase, 'buy');
G.buy(s);
assert.strictEqual(s.players[0].cash, 11400);
assert.strictEqual(G.canBuild(s, 3), false, 'เพิ่งซื้อ ยังสร้างไม่ได้');
s.owned[1] = { owner: 0, level: 0 };
assert.strictEqual(G.build(s, 3), true, 'ครบสีแล้วสร้างได้');
G.endTurn(s);
G.roll(s, [1, 2]);
assert.strictEqual(s.players[1].cash, 12000 - G.rentTable(3)[1]);

// ผ่านจุดเริ่มต้น และติดคุก
s = G.newGame(two);
s.players[0].pos = 39;
G.roll(s, [1, 2]);
assert.ok(s.players[0].cash >= 12000 + G.GO_BONUS - 600);
s = G.newGame(two);
s.players[0].pos = 27;
G.roll(s, [1, 2]);
assert.strictEqual(s.players[0].jail, 1);

// ล้มละลาย: ที่ดินตกเป็นของเจ้าหนี้
s = G.newGame(two);
s.owned[39] = { owner: 1, level: 4 };
s.owned[1] = { owner: 0, level: 0 };
s.players[0].pos = 36;
s.players[0].cash = 100;
G.roll(s, [1, 2]);
assert.strictEqual(s.phase, 'debt');
assert.strictEqual(G.canRaise(s), false);
G.autoSettle(s);
assert.ok(s.players[0].out);
assert.strictEqual(s.owned[1].owner, 1);
G.endTurn(s);
assert.strictEqual(s.phase, 'over');
assert.strictEqual(s.winner, 1);

// เลือกเลขเต๋า: ผลรวมต้องตรงเสมอ
for (let n = 2; n <= 12; n++) for (let k = 0; k < 50; k++) { const d = G.pairFor(n); assert.ok(d[0] + d[1] === n && d.every((x) => x >= 1 && x <= 6)); }
s = G.newGame(two);
G.roll(s, G.pairFor(7));
assert.strictEqual(s.players[0].pos, 7);

// การ์ดพิเศษ
const cardGame = (c) => { const g = G.newGame([{ name: 'ก' }, { name: 'ข' }, { name: 'ค' }]); g.card = { kind: 'luck', index: LUCKS.findIndex((x) => x === c) }; g.phase = 'card'; return g; };
const raid = LUCKS.find((c) => c.raid), cut = LUCKS.find((c) => c.blackout), sh = LUCKS.find((c) => c.shield);
let g = cardGame(raid); g.players[2].cash = 20000;
G.resolveCard(g);
assert.strictEqual(g.players[2].cash, 20000 - raid.raid); assert.strictEqual(g.players[0].cash, 12000 + raid.raid);
g = cardGame(raid); g.players[2].cash = 20000; g.players[2].shield = 1;
G.resolveCard(g);
assert.strictEqual(g.players[2].cash, 20000); assert.strictEqual(g.players[2].shield, 0, 'บัตรป้องกันถูกใช้');
g = cardGame(cut); g.owned[1] = { owner: 1, level: 0 }; g.owned[3] = { owner: 1, level: 0 }; g.owned[6] = { owner: 2, level: 0 };
G.resolveCard(g);
assert.ok(g.players[1].dark > 0 && !g.players[2].dark, 'ตัดไฟคนที่ดินเยอะสุด');
g.phase = 'roll'; g.turn = 2; g.players[2].pos = 0;
G.roll(g, [1, 2]);
assert.strictEqual(g.players[2].cash, 12000, 'ไฟดับ ไม่ต้องจ่ายค่าเช่า');
g = cardGame(sh); G.resolveCard(g); assert.strictEqual(g.players[0].shield, 1);
// เลือกเป้าหมายปล้น/ตัดไฟ
g = cardGame(raid); g.players[1].cash = 3000; g.players[2].cash = 20000; const before1 = g.players[1].cash;
G.resolveCard(g, 1); assert.strictEqual(g.players[1].cash, before1 - raid.raid > 0 ? before1 - raid.raid : 0, 'ปล้นคนที่เลือก'); assert.strictEqual(g.players[2].cash, 20000);
g = cardGame(cut); g.owned[1] = { owner: 1, level: 0 }; g.owned[3] = { owner: 2, level: 0 }; g.owned[6] = { owner: 2, level: 0 };
G.resolveCard(g, 1); assert.ok(g.players[1].dark > 0 && !(g.players[2].dark > 0), 'ตัดไฟคนที่เลือก');
// ทอยคู่ 3 ครั้งติดคุก
g = G.newGame([{ name: 'ก' }, { name: 'ข' }]);
G.roll(g, [1, 1]); G.skip(g); if (g.phase === 'card') G.resolveCard(g); G.endTurn(g);
assert.strictEqual(g.turn, 0, 'ได้ทอยอีก');
if (g.phase === 'roll') { G.roll(g, [2, 2]); if (g.phase === 'buy') G.skip(g); if (g.phase === 'card') G.resolveCard(g); if (g.phase === 'end') G.endTurn(g); }
if (g.phase === 'roll' && g.turn === 0) { G.roll(g, [3, 3]); assert.ok(g.players[0].jail > 0 && g.players[0].pos === 10, 'ทอยคู่ 3 ครั้งติดคุก'); }
const up = LUCKS.find((c) => c.upgrade);
g = cardGame(up); g.owned[1] = { owner: 0, level: 1 }; g.owned[3] = { owner: 0, level: 0 }; G.resolveCard(g);
assert.strictEqual(g.owned[1].level, 2, 'อัพเกรดตึก 1 ระดับ'); assert.strictEqual(g.owned[3].level, 0);
g = cardGame(up); G.resolveCard(g); // ไม่มีที่ดิน ต้องไม่พัง

// จำลองเกมเต็ม
function play(players, opt) {
  const g = G.newGame(Array.from({ length: players }, (_, i) => ({ name: 'P' + i })), opt);
  let steps = 0;
  while (g.phase !== 'over') {
    assert.ok(++steps < 30000, 'เกมไม่จบ');
    const p = G.cur(g);
    if (g.phase === 'roll' || g.phase === 'end') {
      G.propsOf(g, p.id).forEach((i) => { if (p.cash - G.buildCost(i) > 2000) G.build(g, i); });
    }
    if (g.phase === 'roll') {
      if (p.jail && p.cash > 3000) G.leaveJail(g, 'pay');
      G.roll(g);
    } else if (g.phase === 'buy') (p.cash - TILES[p.pos].price >= 1000 ? G.buy(g) : G.skip(g));
    else if (g.phase === 'card') G.resolveCard(g);
    else if (g.phase === 'debt') G.autoSettle(g);
    else G.endTurn(g);
    for (const q of g.players) assert.ok(q.cash >= 0 && Number.isFinite(q.cash), 'เงินผิดปกติ ' + q.cash);
    for (const i in g.owned) assert.ok(!g.players[g.owned[i].owner].out);
  }
  return g;
}
for (const rounds of [20, 300]) {
  for (const n of [2, 4, 6]) {
    let bust = 0, round = 0;
    for (let k = 0; k < 500; k++) {
      const g = play(n, { rounds, minutes: 0 });
      bust += g.reason.includes('ล้มละลาย'); round += g.round;
    }
    console.log({ จำกัดรอบ: rounds, คน: n, จบเพราะล้มละลาย: bust / 500, รอบเฉลี่ย: Math.round(round / 500) });
  }
}
console.log('ผ่านทั้งหมด');
