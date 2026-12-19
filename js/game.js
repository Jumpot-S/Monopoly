/* เอนจินกติกา ไม่ยุ่งกับหน้าจอ สถานะทั้งหมดเป็น JSON จึงบันทึก/โหลดได้ */
(function (root) {
  const D = typeof module !== 'undefined' ? require('./data.js') : root.DATA;
  const { GROUPS, TILES, LUCKS, FATES } = D;

  const GO_BONUS = 1500;
  const BAIL = 500;
  const MAX_LEVEL = 4;
  const LEVEL_NAMES = ['ที่ดิน', 'บ้าน', 'ตึกแถว', 'คอนโด', 'โรงแรม'];
  const RENT = [0.1, 0.5, 1.5, 3.2, 5]; // สัดส่วนของราคาที่ดิน ตามระดับ
  const STATION_RENT = [0, 250, 500, 1000, 2000];
  const JAIL = TILES.findIndex((t) => t.type === 'jail');
  const DEFAULTS = { startCash: 12000, rounds: 0, minutes: 45, jackpot: true };

  const rand = (n) => Math.floor(Math.random() * n);
  function shuffle(n) {
    const a = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) {
      const j = rand(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function newGame(players, options = {}, now = Date.now()) {
    const opt = { ...DEFAULTS, ...options };
    return {
      opt,
      players: players.map((p, id) => ({
        id, name: p.name, color: p.color, char: p.char, icon: p.icon, bot: !!p.bot,
        cash: opt.startCash, pos: 0, jail: 0, passes: 0, shield: 0, dark: 0, out: false,
      })),
      owned: {}, // ช่อง -> { owner, level }
      turn: 0, round: 1, pot: 0,
      phase: 'roll', // roll | buy | card | debt | end | over
      dice: [1, 1], doubles: 0, again: false, canBuild: null, canTake: null, event: null,
      card: null, debt: null,
      decks: { luck: [], fate: [] },
      log: [], startedAt: now, winner: null, reason: '',
    };
  }

  // ทอยเต๋าหาคนเริ่มก่อน: ทอย 2 ลูก แต้มสูงสุดชนะ ถ้าเสมอให้คนที่เสมอทอยใหม่
  function rollOpening(s) {
    let ids = s.players.map((p) => p.id);
    const rounds = [];
    while (ids.length > 1 && rounds.length < 20) {
      const r = ids.map((id) => { const dice = [1 + rand(6), 1 + rand(6)]; return { id, dice, total: dice[0] + dice[1] }; });
      rounds.push(r);
      const top = Math.max(...r.map((x) => x.total));
      ids = r.filter((x) => x.total === top).map((x) => x.id);
    }
    const winner = ids[0];
    s.turn = winner;
    s.opening = { rounds, winner };
    log(s, `🎲 ทอยหาคนเริ่มก่อน: ${s.players[winner].name} ได้เดินก่อน`);
    return s;
  }

  const cur = (s) => s.players[s.turn];
  const active = (s) => s.players.filter((p) => !p.out);
  const log = (s, msg) => { s.log.unshift(msg); if (s.log.length > 80) s.log.pop(); };
  const baht = (n) => '฿' + Math.round(n).toLocaleString('en-US');

  const propsOf = (s, id) => Object.keys(s.owned).map(Number).filter((i) => s.owned[i].owner === id);
  const hasSet = (s, id, group) => TILES.every((t, i) => t.group !== group || s.owned[i]?.owner === id);
  const buildCost = (i) => Math.round(TILES[i].price / 200) * 100;
  const rentTable = (i) => RENT.map((m) => Math.round((TILES[i].price * m) / 10) * 10);

  function rentOf(s, i, dice = s.dice) {
    const t = TILES[i];
    const own = s.owned[i];
    const count = TILES.filter((x, j) => x.type === t.type && s.owned[j]?.owner === own.owner).length;
    let r;
    if (t.type === 'station') r = STATION_RENT[count];
    else if (t.type === 'util') r = (dice[0] + dice[1]) * (count > 1 ? 100 : 40);
    else {
      const base = rentTable(i)[own.level];
      r = own.level === 0 && hasSet(s, own.owner, t.group) ? base * 2 : base;
    }
    const ev = s.event;
    if (ev) {
      if (ev.kind === 'recession') r *= 0.5;
      else if (ev.kind === 'festival' && t.group === ev.group) r *= 2;
      else if (ev.kind === 'olympics' && i === ev.tile) r *= 3;
    }
    return Math.round(r / 10) * 10;
  }

  const goBonus = (s) => (s.event && s.event.kind === 'boom' ? GO_BONUS * 2 : GO_BONUS);

  // เหตุการณ์เมือง: สุ่มตอนขึ้นรอบใหม่ มีผลหลายรอบ
  function rollEvent(s) {
    if (s.event && s.round > s.event.until) {
      log(s, `${s.event.icon} จบเหตุการณ์: ${s.event.title}`);
      s.event = null;
    }
    if (s.event || rand(100) >= 55) return;
    const kinds = ['festival', 'recession', 'boom', 'olympics'];
    const kind = kinds[rand(kinds.length)];
    let ev;
    if (kind === 'festival') {
      const owned = [...new Set(Object.keys(s.owned).map((i) => TILES[i].group).filter(Boolean))];
      const gs = owned.length ? owned : Object.keys(GROUPS);
      const group = gs[rand(gs.length)];
      ev = { kind, icon: '🎉', group, title: `เทศกาลกลุ่ม${GROUPS[group].name}`, text: `ค่าผ่านทางกลุ่ม${GROUPS[group].name} ×2`, rounds: 3 };
    } else if (kind === 'recession') {
      ev = { kind, icon: '📉', title: 'เศรษฐกิจตกต่ำ', text: 'ค่าผ่านทางทุกช่องลดครึ่งหนึ่ง', rounds: 2 };
    } else if (kind === 'boom') {
      ev = { kind, icon: '🏦', title: 'เศรษฐกิจบูม', text: `ผ่านจุดเริ่มต้นรับ ${baht(GO_BONUS * 2)}`, rounds: 2 };
    } else {
      const owned = Object.keys(s.owned).map(Number).filter((i) => TILES[i].type === 'prop');
      if (!owned.length) return;
      const tile = owned[rand(owned.length)];
      ev = { kind, icon: '🏅', tile, title: `มหกรรมกีฬาที่${TILES[tile].name}`, text: `ค่าผ่านทาง${TILES[tile].name} ×3`, rounds: 3 };
    }
    ev.until = s.round + ev.rounds - 1;
    ev.id = s.round + ':' + kind;
    s.event = ev;
    log(s, `${ev.icon} ${ev.title}! ${ev.text} (${ev.rounds} รอบ)`);
  }

  // ซื้อกิจการ: ซื้อทับช่องของคนอื่นในราคา 2 เท่าของมูลค่า (ยกเว้นโรงแรม)
  const takeoverCost = (s, i) => 2 * (TILES[i].price + s.owned[i].level * buildCost(i));
  function canTakeover(s) {
    const p = cur(s);
    const i = p.pos;
    const o = s.owned[i];
    return s.phase === 'end' && !p.out && s.canTake === i && !!o && o.owner !== p.id &&
      TILES[i].type === 'prop' && o.level < MAX_LEVEL && p.cash >= takeoverCost(s, i);
  }
  function takeover(s) {
    const events = [];
    if (!canTakeover(s)) return events;
    const p = cur(s);
    const i = p.pos;
    const o = s.owned[i];
    const owner = s.players[o.owner];
    const c = takeoverCost(s, i);
    p.cash -= c;
    owner.cash += c;
    o.owner = p.id;
    s.canTake = null;
    events.push({ type: 'money', player: p.id, amount: -c }, { type: 'money', player: owner.id, amount: c });
    log(s, `🏢 ${p.name} ซื้อกิจการ${TILES[i].name}จาก ${owner.name} ในราคา ${baht(c)}`);
    return events;
  }

  // มูลค่ารวม ใช้ตัดสินผู้ชนะ
  const worth = (s, id) => s.players[id].cash + propsOf(s, id).reduce(
    (sum, i) => sum + TILES[i].price + s.owned[i].level * buildCost(i), 0);
  // เงินที่หาได้ถ้าขายทุกอย่าง (ขายคืนครึ่งราคา)
  const liquid = (s, id) => s.players[id].cash + (worth(s, id) - s.players[id].cash) / 2;
  const ranking = (s) => s.players.map((p) => ({ p, worth: p.out ? 0 : worth(s, p.id) }))
    .sort((a, b) => Number(a.p.out) - Number(b.p.out) || b.worth - a.worth);

  function canBuild(s, i) {
    const own = s.owned[i];
    const p = cur(s);
    return !!own && own.owner === p.id && TILES[i].type === 'prop' && own.level < MAX_LEVEL &&
      (s.phase === 'roll' || s.phase === 'end') && p.cash >= buildCost(i) &&
      (s.canBuild === i || hasSet(s, p.id, TILES[i].group));
  }
  function build(s, i) {
    if (!canBuild(s, i)) return false;
    const p = cur(s);
    p.cash -= buildCost(i);
    s.owned[i].level++;
    if (s.canBuild === i) s.canBuild = null;
    log(s, `🏗️ ${p.name} สร้าง${LEVEL_NAMES[s.owned[i].level]}ที่${TILES[i].name}`);
    return true;
  }

  // ขายตึกก่อน ถ้าไม่มีตึกจึงขายที่ดิน
  function sellOne(s, p, i) {
    const own = s.owned[i];
    if (!own || own.owner !== p.id) return false;
    if (own.level > 0) {
      p.cash += buildCost(i) / 2;
      own.level--;
      log(s, `${p.name} ขายตึกที่${TILES[i].name}`);
    } else {
      p.cash += TILES[i].price / 2;
      delete s.owned[i];
      log(s, `${p.name} ขายโฉนด${TILES[i].name}คืนธนาคาร`);
    }
    return true;
  }
  function sell(s, i) {
    if (!['roll', 'end', 'debt', 'buy'].includes(s.phase)) return false;
    return sellOne(s, cur(s), i);
  }
  function autoRaise(s, p, amount) {
    while (p.cash < amount) {
      const mine = propsOf(s, p.id).sort((a, b) => TILES[a].price - TILES[b].price);
      if (!mine.length) return;
      const built = mine.find((i) => s.owned[i].level > 0);
      sellOne(s, p, built ?? mine[0]);
    }
  }

  function bankrupt(s, p, creditor) {
    propsOf(s, p.id).forEach((i) => {
      while (s.owned[i].level > 0) sellOne(s, p, i);
      if (creditor && !creditor.out) s.owned[i].owner = creditor.id;
      else delete s.owned[i];
    });
    if (creditor) creditor.cash += p.cash;
    p.cash = 0;
    p.out = true;
    p.jail = 0;
    log(s, `💸 ${p.name} ล้มละลาย!`);
  }

  // payees: [{ id: ผู้รับ หรือ null = ธนาคาร, amount }]
  function transfer(s, p, payees) {
    for (const { id, amount } of payees) {
      p.cash -= amount;
      if (id !== null) s.players[id].cash += amount;
      else if (s.opt.jackpot) s.pot += amount;
    }
  }
  const total = (payees) => payees.reduce((n, x) => n + x.amount, 0);

  // ผู้เล่นตาปัจจุบันจ่าย ถ้าเงินไม่พอจะเข้าโหมดหาเงิน
  function charge(s, payees) {
    const p = cur(s);
    if (p.cash >= total(payees)) { transfer(s, p, payees); return true; }
    s.debt = { payees };
    s.phase = 'debt';
    return false;
  }
  // เรียกหลังขายของ หรือเมื่อยอมล้มละลาย
  function settle(s) {
    if (s.phase !== 'debt' || cur(s).cash < total(s.debt.payees)) return false;
    transfer(s, cur(s), s.debt.payees);
    s.debt = null;
    s.phase = 'end';
    return true;
  }
  const canRaise = (s) => s.phase === 'debt' && liquid(s, s.turn) >= total(s.debt.payees);
  function autoSettle(s) {
    if (s.phase !== 'debt') return false;
    const p = cur(s);
    if (canRaise(s)) {
      autoRaise(s, p, total(s.debt.payees));
      return settle(s);
    }
    const { payees } = s.debt;
    const creditor = payees.length === 1 && payees[0].id !== null ? s.players[payees[0].id] : null;
    bankrupt(s, p, creditor);
    s.debt = null;
    s.again = false;
    s.phase = 'end';
    return true;
  }

  function goJail(s, events) {
    const p = cur(s);
    events.push({ type: 'move', player: p.id, to: JAIL, jump: true });
    p.pos = JAIL;
    p.jail = 1;
    s.again = false;
    s.phase = 'end';
    log(s, `🚔 ${p.name} ติดคุก`);
  }

  function advance(s, to, events, forward = true) {
    const p = cur(s);
    events.push({ type: 'move', player: p.id, to, forward });
    if (forward && to <= p.pos) {
      const gb = goBonus(s);
      p.cash += gb;
      events.push({ type: 'money', player: p.id, amount: gb });
      log(s, `🏁 ${p.name} ผ่านจุดเริ่มต้น รับ ${baht(gb)}`);
    }
    p.pos = to;
  }

  function land(s, events) {
    const p = cur(s);
    const i = p.pos;
    const t = TILES[i];
    s.phase = 'end';
    if (t.price) {
      const own = s.owned[i];
      if (!own) {
        if (p.cash >= t.price) s.phase = 'buy';
        else log(s, `${p.name} เงินไม่พอซื้อ${t.name}`);
      } else if (own.owner === p.id) {
        if (t.type === 'prop') s.canBuild = i;
      } else {
        const amount = rentOf(s, i);
        const owner = s.players[own.owner];
        if (owner.dark > 0) {
          log(s, `💡 ${owner.name} ไฟดับ ${p.name} ไม่ต้องจ่ายค่าผ่านทาง`);
        } else {
          log(s, `${p.name} จ่ายค่าผ่านทาง ${baht(amount)} ให้ ${owner.name}`);
          events.push({ type: 'money', player: p.id, amount: -amount });
          events.push({ type: 'money', player: owner.id, amount });
          charge(s, [{ id: owner.id, amount }]);
        }
        if (s.phase === 'end' && t.type === 'prop') s.canTake = i;
      }
    } else if (t.type === 'tax') {
      log(s, `${p.name} จ่าย${t.name} ${baht(t.amount)}`);
      events.push({ type: 'money', player: p.id, amount: -t.amount });
      charge(s, [{ id: null, amount: t.amount }]);
    } else if (t.type === 'luck' || t.type === 'fate') {
      if (!s.decks[t.type].length) s.decks[t.type] = shuffle((t.type === 'luck' ? LUCKS : FATES).length);
      s.card = { kind: t.type, index: s.decks[t.type].pop() };
      s.phase = 'card';
    } else if (t.type === 'goto') {
      goJail(s, events);
    } else if (t.type === 'park' && s.pot) {
      p.cash += s.pot;
      events.push({ type: 'money', player: p.id, amount: s.pot });
      log(s, `🎉 ${p.name} รับเงินกองกลาง ${baht(s.pot)}`);
      s.pot = 0;
    }
  }

  const cardData = (c) => (c.kind === 'luck' ? LUCKS : FATES)[c.index];

  function roll(s, dice) {
    const events = [];
    if (s.phase !== 'roll') return events;
    const p = cur(s);
    s.dice = dice || [1 + rand(6), 1 + rand(6)];
    s.canBuild = null;
    s.canTake = null;
    const [a, b] = s.dice;
    const double = a === b;
    events.push({ type: 'dice', dice: s.dice });
    log(s, `🎲 ${p.name} ทอยได้ ${a}+${b}`);
    s.again = false;
    if (p.jail) {
      if (double) {
        p.jail = 0;
        log(s, `${p.name} ทอยได้แต้มคู่ ออกจากคุก`);
      } else {
        // ติดครบ 3 ตา (ไม่ได้แต้มคู่เลย) ถึงพ้นโทษ และเริ่มเดินตาหน้า
        p.jail++;
        s.phase = 'end';
        if (p.jail > 3) { p.jail = 0; log(s, `${p.name} ติดคุกครบ 3 ตาแล้ว ตาหน้าเดินได้ตามปกติ`); }
        else log(s, `${p.name} ยังติดคุกอยู่ (ตาที่ ${p.jail - 1}/3)`);
        return events;
      }
    } else if (double) {
      s.doubles++;
      if (s.doubles >= 3) {
        log(s, `${p.name} ทอยคู่ 3 ครั้งติด`);
        goJail(s, events);
        return events;
      }
      s.again = true;
    }
    advance(s, (p.pos + a + b) % TILES.length, events);
    land(s, events);
    return events;
  }

  // ออกจากคุกก่อนทอย: 'pay' | 'pass'
  function leaveJail(s, how) {
    const p = cur(s);
    if (s.phase !== 'roll' || !p.jail) return false;
    if (how === 'pay') {
      if (p.cash < BAIL) return false;
      transfer(s, p, [{ id: null, amount: BAIL }]);
    } else if (how === 'pass') {
      if (!p.passes) return false;
      p.passes--;
    } else return false;
    p.jail = 0;
    log(s, `${p.name} ออกจากคุกแล้ว`);
    return true;
  }

  function buy(s) {
    const p = cur(s);
    const t = TILES[p.pos];
    if (s.phase !== 'buy' || p.cash < t.price) return false;
    p.cash -= t.price;
    s.owned[p.pos] = { owner: p.id, level: 0 };
    s.phase = 'end';
    log(s, `📜 ${p.name} ซื้อ${t.name} ${baht(t.price)}`);
    return true;
  }
  const skip = (s) => { if (s.phase === 'buy') s.phase = 'end'; };

  // เป้าหมายที่เลือกได้สำหรับการ์ดโจมตี: 'raid' = ทุกคนที่ยังอยู่, 'blackout' = คนที่มีโฉนด
  function targetsFor(s, kind) {
    return s.players.filter((o) => o.id !== s.turn && !o.out && (kind !== 'blackout' || propsOf(s, o.id).length));
  }
  function resolveCard(s, target) {
    const events = [];
    if (s.phase !== 'card') return events;
    const p = cur(s);
    const c = cardData(s.card);
    s.card = null;
    s.phase = 'end';
    log(s, `${p.name}: ${c.text}`);
    const money = (id, amount) => events.push({ type: 'money', player: id, amount });
    const others = active(s).filter((o) => o.id !== p.id);
    const pay = (payees) => { money(p.id, -total(payees)); charge(s, payees); };

    if (c.gain) { p.cash += c.gain; money(p.id, c.gain); }
    if (c.lose) pay([{ id: null, amount: c.lose }]);
    if (c.give) {
      others.forEach((o) => money(o.id, c.give));
      pay(others.map((o) => ({ id: o.id, amount: c.give })));
    }
    if (c.each) {
      others.forEach((o) => {
        autoRaise(s, o, c.each);
        const amount = Math.min(o.cash, c.each);
        o.cash -= amount;
        p.cash += amount;
        money(o.id, -amount);
      });
      money(p.id, c.each * others.length);
    }
    if (c.repair) {
      const levels = propsOf(s, p.id).reduce((n, i) => n + s.owned[i].level, 0);
      if (levels) pay([{ id: null, amount: levels * c.repair }]);
    }
    if (c.pass) p.passes++;
    const guard = (who, what) => {
      if ((who.shield || 0) <= 0) return false;
      who.shield--;
      log(s, `🛡️ ${who.name} ใช้บัตรป้องกัน กัน${what}ได้`);
      return true;
    };
    if (c.shield) { p.shield = (p.shield || 0) + 1; log(s, `🛡️ ${p.name} ได้บัตรป้องกัน`); }
    if (c.upgrade) {
      const opts = propsOf(s, p.id).filter((i) => TILES[i].type === 'prop' && s.owned[i].level < MAX_LEVEL)
        .sort((a, b) => s.owned[b].level - s.owned[a].level || TILES[b].price - TILES[a].price);
      if (opts.length) {
        const i = opts[0];
        s.owned[i].level++;
        log(s, `🏗️ ${p.name} ได้อัพเกรด${TILES[i].name}เป็น${LEVEL_NAMES[s.owned[i].level]}ฟรี`);
      } else log(s, `${p.name} ไม่มีที่ดินให้อัพเกรด`);
    }
    if (c.raid) {
      const victim = others.find((o) => o.id === target) || [...others].sort((a, b) => b.cash - a.cash)[0];
      if (victim && !guard(victim, 'การปล้น')) {
        const amount = Math.min(victim.cash, c.raid);
        victim.cash -= amount;
        p.cash += amount;
        money(victim.id, -amount);
        money(p.id, amount);
        log(s, `🏴‍☠️ ${p.name} ปล้น ${baht(amount)} จาก ${victim.name}`);
      }
    }
    if (c.blackout) {
      const count = (o) => propsOf(s, o.id).length;
      const victim = others.find((o) => o.id === target && count(o)) || others.filter(count).sort((a, b) => count(b) - count(a) || b.cash - a.cash)[0];
      if (victim && !guard(victim, 'การตัดไฟ')) {
        victim.dark = c.blackout;
        log(s, `💡 ตัดไฟ! ที่ดินของ ${victim.name} เก็บค่าเช่าไม่ได้ ${c.blackout} ตา`);
      } else if (!victim) log(s, 'ไม่มีใครมีที่ดินให้ตัดไฟ');
    }
    if (c.robbed && !guard(p, 'โจร')) pay([{ id: null, amount: c.robbed }]);
    if (c.blackoutSelf && propsOf(s, p.id).length && !guard(p, 'ไฟดับ')) {
      p.dark = c.blackoutSelf;
      log(s, `💡 ที่ดินของ ${p.name} ไฟดับ`);
    }
    if (c.jail) goJail(s, events);
    else if (c.move !== undefined) { advance(s, c.move, events); land(s, events); }
    else if (c.steps) { advance(s, (p.pos + c.steps + TILES.length) % TILES.length, events, c.steps > 0); land(s, events); }
    else if (c.nearest) {
      let to = p.pos;
      do to = (to + 1) % TILES.length; while (TILES[to].type !== 'station');
      advance(s, to, events);
      land(s, events);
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
    s.canBuild = null;
    s.canTake = null;
    if (active(s).length <= 1) { finish(s, 'คนอื่นล้มละลายหมดแล้ว'); return true; }
    if (s.again && !cur(s).out && !cur(s).jail) {
      s.again = false;
      s.phase = 'roll';
      log(s, `${cur(s).name} ได้แต้มคู่ ทอยอีกครั้ง!`);
      return true;
    }
    s.again = false;
    s.doubles = 0;
    if (cur(s).dark > 0) cur(s).dark--;
    const from = s.turn;
    do s.turn = (s.turn + 1) % s.players.length; while (s.players[s.turn].out);
    // ครบรอบ: ทุกคนได้เล่นเท่ากันก่อนจบ
    if (s.turn <= from) {
      if (s.opt.rounds && s.round >= s.opt.rounds) { finish(s, `เล่นครบ ${s.opt.rounds} รอบ`); return true; }
      if (s.opt.minutes && now - s.startedAt >= s.opt.minutes * 60000) { finish(s, `ครบเวลา ${s.opt.minutes} นาที`); return true; }
      s.round++;
      rollEvent(s);
    }
    s.phase = 'roll';
    return true;
  }

  const api = {
    GO_BONUS, BAIL, MAX_LEVEL, LEVEL_NAMES, STATION_RENT, DEFAULTS,
    newGame, rollOpening, roll, leaveJail, buy, skip, build, canBuild, sell, settle, canRaise, autoSettle,
    resolveCard, targetsFor, takeover, canTakeover, takeoverCost, goBonus, rollEvent, endTurn, finish, cur, active, cardData, rentOf, rentTable, buildCost, worth,
    ranking, propsOf, hasSet, total, baht,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Game = api;
})(this);
