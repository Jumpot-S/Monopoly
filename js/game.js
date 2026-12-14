/* เอนจินกติกา ไม่ยุ่งกับหน้าจอ สถานะทั้งหมดเป็น JSON จึงบันทึก/โหลดได้ */
(function (root) {
  const D = typeof module !== 'undefined' ? require('./data.js') : root.DATA;
  const { TILES, GIFTS, FATES, MISSIONS } = D;

  const START_BONUS = 300;
  const DISH_FEE = 100;
  const MAX_LEVEL = 3;
  const DISH = TILES.findIndex((t) => t.type === 'dish');

  const rand = (n) => Math.floor(Math.random() * n);
  function shuffle(n) {
    const a = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) {
      const j = rand(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const DEFAULTS = { startCash: 2000, rounds: 10, target: 4000, minutes: 0, missions: true };

  function newGame(players, options = {}, now = Date.now()) {
    const opt = { ...DEFAULTS, ...options };
    return {
      opt,
      players: players.map((p, id) => ({
        id, name: p.name, token: p.token, color: p.color, bot: !!p.bot,
        cash: opt.startCash, pos: 0, jail: 0, passes: 0,
      })),
      owned: {}, // ช่อง -> { owner, level }
      turn: 0,
      round: 1,
      phase: 'roll', // roll | buy | upgrade | card | mission | end | over
      dice: [1, 1],
      card: null,
      decks: { gift: [], fate: [], mission: [] },
      log: [],
      startedAt: now,
      winner: null,
      reason: '',
    };
  }

  const cur = (s) => s.players[s.turn];
  const log = (s, msg) => { s.log.unshift(msg); if (s.log.length > 60) s.log.pop(); };

  function propsOf(s, id) {
    return Object.keys(s.owned).map(Number).filter((i) => s.owned[i].owner === id);
  }
  function hasSet(s, id, group) {
    return TILES.every((t, i) => t.group !== group || (s.owned[i] && s.owned[i].owner === id));
  }
  const upgradeCost = (i) => Math.round(TILES[i].price / 20) * 10;
  function rentOf(s, i) {
    const own = s.owned[i];
    const base = Math.round(TILES[i].price / 50) * 10; // ~20% ของราคา
    const mult = [1, 2, 3, 4.5][own.level];
    const set = hasSet(s, own.owner, TILES[i].group) ? 1.5 : 1;
    return Math.round((base * mult * set) / 10) * 10;
  }
  function worth(s, id) {
    return s.players[id].cash + propsOf(s, id).reduce(
      (sum, i) => sum + TILES[i].price + s.owned[i].level * upgradeCost(i), 0);
  }
  const ranking = (s) => s.players.map((p) => ({ p, worth: worth(s, p.id) }))
    .sort((a, b) => b.worth - a.worth || b.p.cash - a.p.cash);

  function poorest(s, exceptId) {
    return s.players.filter((p) => p.id !== exceptId).sort((a, b) => a.cash - b.cash)[0];
  }

  // จ่ายแต้ม: ถ้าไม่พอจะขายคืนครึ่งราคาอัตโนมัติ ไม่มีใครตกรอบ
  function pay(s, p, amount, to) {
    while (p.cash < amount) {
      const mine = propsOf(s, p.id).sort((a, b) => TILES[a].price - TILES[b].price);
      if (!mine.length) break;
      const up = mine.find((i) => s.owned[i].level > 0);
      if (up !== undefined) {
        s.owned[up].level--;
        p.cash += upgradeCost(up) / 2;
        log(s, `${p.name} ลดระดับ ${TILES[up].name} เพื่อหาแต้ม`);
      } else {
        const i = mine[0];
        delete s.owned[i];
        p.cash += TILES[i].price / 2;
        log(s, `${p.name} ขายคืน ${TILES[i].name}`);
      }
    }
    const paid = Math.min(p.cash, amount);
    p.cash -= paid;
    if (to) to.cash += paid;
    return paid;
  }

  function sendToDish(s, p) {
    p.pos = DISH;
    p.jail = 1;
    s.phase = 'end';
    log(s, `🧽 ${p.name} ต้องไปช่วยล้างจาน`);
  }

  function draw(s, kind) {
    const list = { gift: GIFTS, fate: FATES, mission: MISSIONS }[kind];
    if (!s.decks[kind].length) s.decks[kind] = shuffle(list.length);
    return s.decks[kind].pop();
  }
  const cardData = (c) => ({ gift: GIFTS, fate: FATES, mission: MISSIONS })[c.kind][c.index];

  function openCard(s, kind) {
    s.card = { kind, index: draw(s, kind) };
    s.phase = kind === 'mission' ? 'mission' : 'card';
  }

  function advance(s, p, to, events, forward) {
    if (forward && to <= p.pos) {
      p.cash += START_BONUS;
      log(s, `🎁 ${p.name} ผ่านจุดเริ่มต้น รับ +${START_BONUS}`);
      events.push({ type: 'bonus', player: p.id, amount: START_BONUS });
    }
    events.push({ type: 'move', player: p.id, from: p.pos, to, forward });
    p.pos = to;
  }

  function land(s, p, events) {
    const i = p.pos;
    const t = TILES[i];
    s.phase = 'end';
    if (t.type === 'prop') {
      const own = s.owned[i];
      if (!own) {
        if (p.cash >= t.price) s.phase = 'buy';
        else log(s, `${p.name} แต้มไม่พอซื้อ ${t.name}`);
      } else if (own.owner === p.id) {
        if (own.level < MAX_LEVEL && p.cash >= upgradeCost(i)) s.phase = 'upgrade';
      } else {
        const rent = rentOf(s, i);
        const owner = s.players[own.owner];
        const paid = pay(s, p, rent, owner);
        log(s, `${p.name} จ่าย ${paid} ให้ ${owner.name} (${t.name})`);
        events.push({ type: 'rent', from: p.id, to: owner.id, amount: paid });
      }
    } else if (t.type === 'gift' || t.type === 'fate') {
      openCard(s, t.type);
    } else if (t.type === 'goto') {
      events.push({ type: 'move', player: p.id, from: i, to: DISH, jump: true });
      sendToDish(s, p);
    } else if (t.type === 'park') {
      if (s.opt.missions) openCard(s, 'mission');
    }
  }

  function roll(s, dice) {
    const events = [];
    if (s.phase !== 'roll') return events;
    const p = cur(s);
    s.dice = dice || [1 + rand(6), 1 + rand(6)];
    const [a, b] = s.dice;
    events.push({ type: 'dice', dice: s.dice });
    if (p.jail) {
      if (a === b) {
        p.jail = 0;
        log(s, `${p.name} ทอยได้แต้มคู่ พ้นเวรล้างจาน!`);
      } else if (p.jail >= 3) {
        p.jail = 0;
        log(s, `${p.name} ล้างจานครบ 3 ตาแล้ว`);
      } else {
        p.jail++;
        s.phase = 'end';
        log(s, `${p.name} ยังล้างจานอยู่`);
        return events;
      }
    }
    const to = (p.pos + a + b) % TILES.length;
    log(s, `🎲 ${p.name} ทอยได้ ${a}+${b}`);
    advance(s, p, to, events, true);
    land(s, p, events);
    return events;
  }

  // ทางออกจากห้องล้างจานก่อนทอย: 'pay' | 'sing' | 'pass'
  function leaveDish(s, how) {
    const p = cur(s);
    if (s.phase !== 'roll' || !p.jail) return false;
    if (how === 'pay') {
      if (p.cash < DISH_FEE) return false;
      p.cash -= DISH_FEE;
    } else if (how === 'pass') {
      if (!p.passes) return false;
      p.passes--;
    } else if (how !== 'sing') return false;
    p.jail = 0;
    log(s, `${p.name} พ้นเวรล้างจาน${how === 'sing' ? ' ด้วยเสียงเพลง 🎵' : ''}`);
    return true;
  }

  function buy(s) {
    const p = cur(s);
    const t = TILES[p.pos];
    if (s.phase !== 'buy' || p.cash < t.price) return false;
    p.cash -= t.price;
    s.owned[p.pos] = { owner: p.id, level: 0 };
    s.phase = 'end';
    log(s, `${t.icon} ${p.name} สะสม ${t.name}`);
    return true;
  }

  function upgrade(s) {
    const p = cur(s);
    if (s.phase !== 'upgrade') return false;
    const cost = upgradeCost(p.pos);
    p.cash -= cost;
    s.owned[p.pos].level++;
    s.phase = 'end';
    log(s, `⭐ ${p.name} เพิ่มความทรงจำที่ ${TILES[p.pos].name}`);
    return true;
  }

  const skip = (s) => { if (s.phase === 'buy' || s.phase === 'upgrade') s.phase = 'end'; };

  // choice: { success: bool, target: playerId }
  function resolveCard(s, choice = {}) {
    const events = [];
    if (s.phase !== 'card' && s.phase !== 'mission') return events;
    const p = cur(s);
    const c = cardData(s.card);
    const isMission = s.phase === 'mission';
    s.card = null;
    s.phase = 'end';
    const gain = (who, n) => { who.cash += n; log(s, `${who.name} ได้ +${n}`); };
    const lose = (n) => { const x = pay(s, p, n); log(s, `${p.name} เสีย ${x}`); };
    const others = s.players.filter((o) => o.id !== p.id);

    if (isMission) {
      if (!choice.success) { lose(c.skip); return events; }
      if (c.toPoorest && others.length) pay(s, p, c.toPoorest, poorest(s, p.id));
      if (c.allGain) others.forEach((o) => gain(o, c.allGain));
      gain(p, c.win);
      return events;
    }
    if (c.challenge) {
      if (choice.success) gain(p, c.gain);
      else if (c.penalty) lose(c.penalty);
      return events;
    }
    if (c.gain) gain(c.who ? s.players[choice.target ?? p.id] : p, c.gain);
    if (c.lose) lose(c.lose);
    if (c.fromAll) others.forEach((o) => pay(s, o, c.fromAll, p));
    if (c.toAll) others.forEach((o) => pay(s, p, c.toAll, o));
    if (c.toPoorest && others.length) pay(s, p, c.toPoorest, poorest(s, p.id));
    if (c.allGain) s.players.forEach((o) => gain(o, c.allGain));
    if (c.pass) p.passes++;
    if (c.dish) {
      events.push({ type: 'move', player: p.id, from: p.pos, to: DISH, jump: true });
      sendToDish(s, p);
    } else if (c.move !== undefined) {
      advance(s, p, c.move, events, true);
      land(s, p, events);
    } else if (c.steps) {
      const to = (p.pos + c.steps + TILES.length) % TILES.length;
      advance(s, p, to, events, c.steps > 0);
      land(s, p, events);
    }
    return events;
  }

  function finish(s, reason) {
    s.phase = 'over';
    s.reason = reason;
    s.winner = ranking(s)[0].p.id;
  }

  function endTurn(s, now = Date.now()) {
    if (s.phase !== 'end') return false;
    const rich = s.opt.target && s.players.find((p) => p.id === ranking(s)[0].p.id && worth(s, p.id) >= s.opt.target);
    if (rich) {
      finish(s, `${rich.name} สะสมแต้มรวมครบ ${s.opt.target.toLocaleString()}`);
      return true;
    }
    // ได้แต้มคู่ ทอยต่ออีกครั้ง (ยกเว้นอยู่ในห้องล้างจาน)
    s.doubles = s.dice[0] === s.dice[1] && !cur(s).jail ? (s.doubles || 0) + 1 : 0;
    if (s.doubles === 1) {
      s.phase = 'roll';
      log(s, `${cur(s).name} ได้แต้มคู่ ทอยอีกครั้ง!`);
      return true;
    }
    s.doubles = 0;
    s.turn = (s.turn + 1) % s.players.length;
    // เวลาหมดหรือครบรอบ: เล่นจนครบรอบก่อน ทุกคนได้เล่นเท่ากัน
    if (s.turn === 0) {
      if (s.opt.rounds && s.round >= s.opt.rounds) { finish(s, `เล่นครบ ${s.opt.rounds} รอบ`); return true; }
      if (s.opt.minutes && now - s.startedAt >= s.opt.minutes * 60000) { finish(s, `ครบเวลา ${s.opt.minutes} นาที`); return true; }
      s.round++;
    }
    s.phase = 'roll';
    return true;
  }

  const api = {
    START_BONUS, DISH_FEE, MAX_LEVEL, DEFAULTS,
    newGame, roll, leaveDish, buy, upgrade, skip, resolveCard, endTurn, finish,
    cur, cardData, rentOf, upgradeCost, worth, ranking, propsOf, hasSet,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Game = api;
})(this);
