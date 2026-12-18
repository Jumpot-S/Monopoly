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

// ทอยเต๋าแล้วเดินตามแต้ม
s = G.newGame(two);
G.roll(s, [3, 4]);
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
g.doubles = 2; G.roll(g, [3, 3]);
assert.ok(g.players[0].jail > 0 && g.players[0].pos === 10, 'ทอยคู่ 3 ครั้งติดคุก');
// ซื้อกิจการ
g = G.newGame([{ name: 'ก' }, { name: 'ข' }]);
g.owned[3] = { owner: 1, level: 1 }; g.players[0].pos = 1; g.players[0].cash = 20000;
G.roll(g, [1, 1]); if (g.phase === 'card') G.resolveCard(g);
if (g.players[0].pos === 3 && g.phase === 'end') {
  const cost = G.takeoverCost(g, 3), c0 = g.players[0].cash, c1 = g.players[1].cash;
  assert.ok(G.canTakeover(g), 'ซื้อกิจการได้');
  G.takeover(g);
  assert.strictEqual(g.owned[3].owner, 0); assert.strictEqual(g.players[0].cash, c0 - cost); assert.strictEqual(g.players[1].cash, c1 + cost);
  assert.ok(!G.canTakeover(g));
}
g = G.newGame([{ name: 'ก' }, { name: 'ข' }]);
g.owned[3] = { owner: 1, level: 4 }; g.canTake = 3; g.phase = 'end'; g.players[0].pos = 3;
assert.ok(!G.canTakeover(g), 'โรงแรมซื้อทับไม่ได้');
// เหตุการณ์เมือง: ค่าผ่านทาง
g = G.newGame([{ name: 'ก' }, { name: 'ข' }]);
g.owned[3] = { owner: 1, level: 0 };
const r0 = G.rentOf(g, 3);
g.event = { kind: 'recession', until: 9 }; assert.strictEqual(G.rentOf(g, 3), Math.round(r0 / 2 / 10) * 10);
g.event = { kind: 'olympics', tile: 3, until: 9 }; assert.strictEqual(G.rentOf(g, 3), Math.round(r0 * 3 / 10) * 10);
g.event = { kind: 'festival', group: TILES[3].group, until: 9 }; assert.strictEqual(G.rentOf(g, 3), r0 * 2);
g.event = { kind: 'boom', until: 9 }; assert.strictEqual(G.goBonus(g), G.GO_BONUS * 2);
// เหตุการณ์สุ่มเกิดและหมดอายุ
g = G.newGame([{ name: 'ก' }, { name: 'ข' }]); g.owned[3] = { owner: 0, level: 0 };
let got = 0; for (let k = 0; k < 200; k++) { g.event = null; G.rollEvent(g); if (g.event) got++; }
assert.ok(got > 50 && got < 170, 'สุ่มเหตุการณ์ ~55%');
g.event = { kind: 'boom', until: 3, icon: 'x', title: 't' }; g.round = 4; G.rollEvent(g); assert.ok(!g.event || g.event.until > 3, 'หมดอายุ');
// ติดคุก 3 ตา: ไม่ได้คู่ต้องอยู่ครบ 3 ตา ไม่เดินในตาเหล่านั้น แล้วตาที่ 4 ถึงเดินได้
g = G.newGame([{ name: 'ก' }, { name: 'ข' }]);
g.players[0].jail = 1; g.players[0].pos = 10;
for (let k = 0; k < 3; k++) {
  g.phase = 'roll'; g.turn = 0; G.roll(g, [1, 2]);
  assert.strictEqual(g.players[0].pos, 10, `ตาที่ ${k + 1} ต้องไม่เดิน`);
  assert.strictEqual(g.players[0].jail > 0, k < 2, 'พ้นโทษหลังครบ 3 ตา');
}
g.phase = 'roll'; g.turn = 0; G.roll(g, [1, 2]); assert.strictEqual(g.players[0].pos, 13, 'ตาที่ 4 เดินได้');
g.players[0].jail = 2; g.players[0].pos = 10; g.phase = 'roll'; g.turn = 0; G.roll(g, [4, 4]);
assert.strictEqual(g.players[0].jail, 0, 'ได้คู่ออกทันที'); assert.strictEqual(g.players[0].pos, 18);
// ทอยหาคนเริ่มก่อน
{ const seen = new Set();
  for (let k = 0; k < 300; k++) {
    const t = G.rollOpening(G.newGame([{ name: 'ก' }, { name: 'ข' }, { name: 'ค' }]));
    const last = t.opening.rounds[t.opening.rounds.length - 1];
    const top = Math.max(...last.map((x) => x.total));
    assert.strictEqual(last.filter((x) => x.total === top).length, 1, 'ผู้ชนะต้องมีคนเดียว');
    assert.strictEqual(t.turn, t.opening.winner); assert.strictEqual(last.find((x) => x.id === t.turn).total, top);
    seen.add(t.turn);
  }
  assert.strictEqual(seen.size, 3, 'ทุกคนมีโอกาสได้เริ่ม'); }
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
