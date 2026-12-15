(function () {
  const { GROUPS, TILES } = DATA;
  const baht = (n) => Game.baht(n);
  const G = Game;
  const $ = (q) => document.querySelector(q);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('rich.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { v === null ? localStorage.removeItem('rich.' + k) : localStorage.setItem('rich.' + k, JSON.stringify(v)); } catch { /* โหมดส่วนตัว */ } },
  };
  const COLORS = ['#e23b3b', '#2f7fe0', '#27a45c', '#f59331', '#8e4fc4', '#d94f97'];
  const chip = (p) => `<i class="chip" style="--c:${p.color}"></i>`;

  const DEFAULT_NAMES = TILES.map((t) => t.name);
  const applyNames = () => {
    const custom = store.get('names', {});
    TILES.forEach((t, i) => { t.name = custom[i] || DEFAULT_NAMES[i]; });
  };
  applyNames();

  let S = null;
  let busy = false;
  let session = 0; // เปลี่ยนเมื่อออกจากเกม เพื่อยกเลิกแอนิเมชันที่ค้าง
  let shownPos = [];
  let botTimer = 0;

  /* ---------- เสียง ---------- */
  let audio = null;
  let muted = store.get('muted', false);
  function beep(freqs, len = 0.09) {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      freqs.forEach((f, i) => {
        const o = audio.createOscillator();
        const g = audio.createGain();
        const t = audio.currentTime + i * len;
        o.type = 'triangle';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + len);
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + len);
      });
    } catch { /* ไม่มีเสียงก็เล่นได้ */ }
  }
  const sfx = {
    dice: () => beep([300, 420, 360, 500], 0.05),
    step: () => beep([620], 0.04),
    good: () => beep([523, 659, 784, 1046]),
    bad: () => beep([330, 247, 196], 0.14),
  };

  /* ---------- พลุ ---------- */
  const fx = $('#fx');
  const ctx = fx.getContext('2d');
  let sparks = [];
  let drawing = false;
  function firework(bursts = 1) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    fx.width = innerWidth;
    fx.height = innerHeight;
    for (let b = 0; b < bursts; b++) {
      const x = innerWidth * (0.15 + Math.random() * 0.7);
      const y = innerHeight * (0.15 + Math.random() * 0.4);
      const hue = Math.random() * 360;
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const v = 2 + Math.random() * 3;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 60 + Math.random() * 20, hue });
      }
    }
    if (!drawing) { drawing = true; requestAnimationFrame(tick); }
  }
  function tick() {
    ctx.clearRect(0, 0, fx.width, fx.height);
    sparks = sparks.filter((p) => p.life-- > 0);
    for (const p of sparks) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.vx *= 0.98;
      ctx.fillStyle = `hsl(${p.hue} 95% 65% / ${Math.min(1, p.life / 30)})`;
      ctx.fillRect(p.x, p.y, 4, 4);
    }
    drawing = sparks.length > 0;
    if (drawing) requestAnimationFrame(tick);
  }

  /* ---------- กล่องข้อความ ---------- */
  const dialog = $('#dialog');
  let locked = false;
  dialog.addEventListener('cancel', (e) => { if (locked) e.preventDefault(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog && !locked) dialog.close(); });
  dialog.addEventListener('close', () => { if (!dialog.open && S) scheduleBot(); });

  // buttons: [ข้อความ, ฟังก์ชัน, เป็นปุ่มหลักไหม]
  function modal(html, buttons = [['ปิด']], lock = false) {
    locked = lock;
    clearTimeout(botTimer);
    $('#dialog-body').innerHTML = html + '<div class="row"></div>';
    const row = $('#dialog-body .row:last-child');
    for (const [label, fn, primary] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (primary ? ' primary' : '');
      b.textContent = label;
      b.onclick = () => { locked = false; dialog.close(); if (fn) fn(); };
      row.append(b);
    }
    if (!dialog.open) dialog.showModal();
  }

  /* ---------- กระดาน ---------- */
  function cellOf(i) {
    if (i <= 10) return [11, 11 - i];
    if (i <= 20) return [11 - (i - 10), 1];
    if (i <= 30) return [1, 1 + (i - 20)];
    return [1 + (i - 30), 11];
  }
  const short = (n) => (n >= 1000 ? `${n / 1000}k` : String(n));
  function buildBoard() {
    $('#board').querySelectorAll('.tile').forEach((e) => e.remove());
    TILES.forEach((t, i) => {
      const el = document.createElement('button');
      const [r, c] = cellOf(i);
      el.type = 'button';
      el.className = `tile ${t.type}${i % 10 === 0 ? ' corner' : ''}`;
      el.dataset.i = i;
      el.style.gridArea = `${r} / ${c}`;
      if (t.group) el.style.setProperty('--c', GROUPS[t.group].color);
      el.setAttribute('aria-label', t.name);
      el.innerHTML = `${t.group ? '<span class="band"></span><span class="bld"></span>' : `<span class="ico">${t.icon}</span>`}
        <span class="nm">${esc(t.name)}</span>${t.price || t.amount ? `<span class="pr">${short(t.price || t.amount)}</span>` : ''}`;
      el.onclick = () => tileInfo(i);
      $('#board').insertBefore(el, $('#center'));
    });
  }

  function deed(i) {
    const t = TILES[i];
    const own = S.owned[i];
    const color = t.group ? GROUPS[t.group].color : '#4a3b32';
    const row = (label, value, on) => `<tr${on ? ' class="on"' : ''}><td>${label}</td><td>${value}</td></tr>`;
    let rows = '';
    if (t.type === 'prop') {
      rows = G.rentTable(i).map((v, l) => row(l ? `${l}. ${G.LEVEL_NAMES[l]}` : 'ค่าเช่าที่ดินเปล่า', baht(v), own?.level === l)).join('') +
        row('ค่าก่อสร้าง ระดับละ', baht(G.buildCost(i)));
    } else if (t.type === 'station') {
      rows = [1, 2, 3, 4].map((n) => row(`ถือ ${n} สถานี`, baht(G.STATION_RENT[n]))).join('');
    } else rows = row('ถือ 1 แห่ง', 'แต้มเต๋า × 40') + row('ถือ 2 แห่ง', 'แต้มเต๋า × 100');
    return `<div class="deed"><div class="deed-head" style="background:${color}"><small>โฉนดที่ดิน</small><b>${esc(t.name)}</b></div>
      ${t.type === 'prop' && own ? `<div class="deed-art">${ART.building(own.level, S.players[own.owner].color) || '🌱'}</div>` : ''}
      <table>${rows}${row('ราคา', baht(t.price))}</table>
      ${t.group ? `<small>กลุ่ม${GROUPS[t.group].name} · ครบสี ค่าที่ดินเปล่า ×2 และสร้างได้ทุกตา</small>` : ''}
      ${own ? `<p>เจ้าของ: ${chip(S.players[own.owner])} <b>${esc(S.players[own.owner].name)}</b></p>` : ''}</div>`;
  }

  const myTurn = () => !busy && !G.cur(S).bot && ['roll', 'end', 'debt', 'buy'].includes(S.phase);
  function tileInfo(i) {
    if (locked) return;
    const t = TILES[i];
    if (!t.price) {
      const about = {
        go: `เดินผ่านรับเงิน ${baht(G.GO_BONUS)}`,
        jail: `ออกได้โดยจ่าย ${baht(G.BAIL)} ใช้บัตร หรือทอยได้แต้มคู่`,
        park: S.opt.jackpot ? `รับเงินกองกลาง (ตอนนี้ ${baht(S.pot)})` : 'พักฟรี',
        goto: 'ไปเข้าคุกทันที',
        tax: `จ่าย ${baht(t.amount || 0)}`,
        luck: 'จั่วการ์ดเสี่ยงโชค',
        fate: 'จั่วการ์ดดวงชะตา',
      };
      modal(`<div class="big">${t.icon}</div><h2>${esc(t.name)}</h2><p>${about[t.type]}</p>`);
      return;
    }
    const buttons = [['ปิด']];
    if (myTurn() && S.owned[i]?.owner === S.turn) {
      if (G.canBuild(S, i)) buttons.unshift([`🏗️ สร้าง${G.LEVEL_NAMES[S.owned[i].level + 1]} ${baht(G.buildCost(i))}`, () => { act(() => G.build(S, i)); sfx.good(); tileInfo(i); }, true]);
      buttons.push([sellLabel(i), () => { act(() => G.sell(S, i)); tileInfo(i); }]);
    }
    modal(deed(i), buttons);
  }
  const sellLabel = (i) => (S.owned[i].level ? `ขายตึก +${baht(G.buildCost(i) / 2)}` : `ขายที่ดิน +${baht(TILES[i].price / 2)}`);

  // รายการโฉนดของผู้เล่นคนหนึ่ง พร้อมปุ่มสร้าง/ขายถ้าเป็นตาของเขา
  function lands(id) {
    if (locked) return;
    const p = S.players[id];
    const mine = G.propsOf(S, id).sort((a, b) => a - b);
    const manage = id === S.turn && myTurn();
    modal(`<h2>${chip(p)} โฉนดของ ${esc(p.name)}</h2>
      <p>เงินสด ${baht(p.cash)} · รวมทรัพย์สิน ${baht(G.worth(S, id))}</p>
      <ul class="lands">${mine.map((i) => {
        const t = TILES[i];
        const own = S.owned[i];
        return `<li style="--c:${t.group ? GROUPS[t.group].color : '#4a3b32'}"><span class="mini">${ART.building(own.level, p.color) || t.icon || '🌱'}</span>
          <span class="grow">${esc(t.name)}<small>${t.type === 'prop' ? G.LEVEL_NAMES[own.level] + ' · ' : ''}ค่าเช่า ${t.type === 'util' ? 'ตามเต๋า' : baht(G.rentOf(S, i))}</small></span>
          ${manage && G.canBuild(S, i) ? `<button type="button" class="btn small primary" data-build="${i}">สร้าง ${baht(G.buildCost(i))}</button>` : ''}
          ${manage ? `<button type="button" class="btn small" data-sell="${i}">${sellLabel(i)}</button>` : ''}</li>`;
      }).join('') || '<li>ยังไม่มีโฉนด</li>'}</ul>`, [['ปิด']]);
    $('#dialog-body').querySelectorAll('[data-build],[data-sell]').forEach((b) => {
      b.onclick = () => {
        const { build, sell } = b.dataset;
        act(() => (build !== undefined ? G.build(S, +build) : G.sell(S, +sell)));
        (build !== undefined ? sfx.good : sfx.step)();
        lands(id);
      };
    });
  }

  function renderTokens() {
    const layer = $('#tokens');
    const board = $('#board');
    while (layer.children.length < S.players.length) layer.append(document.createElement('div'));
    while (layer.children.length > S.players.length) layer.lastChild.remove();
    S.players.forEach((p, id) => {
      const el = layer.children[id];
      el.hidden = p.out;
      if (p.out) return;
      const at = shownPos[id];
      const tile = board.querySelector(`[data-i="${at}"]`);
      const mates = S.players.filter((q) => !q.out && shownPos[q.id] === at).map((q) => q.id);
      const k = mates.indexOf(id);
      const spread = mates.length > 1 ? tile.offsetWidth * 0.24 : 0;
      const dx = spread * ((k % 3) - (Math.min(mates.length, 3) - 1) / 2);
      const dy = mates.length > 3 ? spread * (k < 3 ? -1 : 1) : 0;
      el.className = 'token' + (id === S.turn ? ' active' : '');
      if (el.dataset.c !== p.color) { el.innerHTML = ART.pawn(p.color); el.dataset.c = p.color; }
      el.style.left = tile.offsetLeft + tile.offsetWidth / 2 + dx + 'px';
      el.style.top = tile.offsetTop + tile.offsetHeight / 2 + dy + 'px';
    });
  }

  function setDie(el, n) {
    const spots = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][n];
    el.innerHTML = [...Array(9).keys()].map((i) => (spots.includes(i) ? '<i></i>' : '<span></span>')).join('');
    el.setAttribute('aria-label', String(n));
  }

  function render() {
    const p = G.cur(S);
    const left = S.opt.minutes ? Math.max(0, Math.ceil(S.opt.minutes - (Date.now() - S.startedAt) / 60000)) : 0;
    $('#status').textContent = `รอบ ${S.round}${S.opt.rounds ? '/' + S.opt.rounds : ''}` +
      (S.opt.minutes ? ` · ${left ? `เหลือ ${left} นาที` : 'รอบสุดท้าย!'}` : '');
    $('#pot').innerHTML = S.opt.jackpot ? `<small>กองกลาง</small>${baht(S.pot)}` : '';
    document.querySelectorAll('.tile').forEach((el) => {
      const i = +el.dataset.i;
      const own = S.owned[i];
      el.classList.toggle('owned', !!own);
      el.classList.toggle('built', !!own?.level);
      el.classList.toggle('here', shownPos[S.turn] === i);
      if (own) el.style.setProperty('--own', S.players[own.owner].color);
      const bld = el.querySelector('.bld');
      const key = own ? `${own.level}-${own.owner}` : '';
      if (bld && bld.dataset.key !== key) {
        bld.dataset.key = key;
        bld.innerHTML = own ? ART.building(own.level, S.players[own.owner].color) : '';
      }
    });
    $('#players').innerHTML = S.players.map((q) => `<li class="${q.id === S.turn ? 'active' : ''}${q.out ? ' out' : ''}"><button type="button" data-p="${q.id}" style="--c:${q.color}">
      <b>${chip(q)} ${esc(q.name)}${q.bot ? ' 🤖' : ''}</b><span class="cash">${q.out ? 'ล้มละลาย' : baht(q.cash)}</span>
      <small>โฉนด ${G.propsOf(S, q.id).length} · รวม ${baht(q.out ? 0 : G.worth(S, q.id))}${q.jail ? ' · 🚔' : ''}${q.passes ? ` · 🎫×${q.passes}` : ''}</small></button></li>`).join('');
    $('#log').innerHTML = S.log.map((l) => `<li>${esc(l)}</li>`).join('');
    $('#turn-name').innerHTML = `${chip(p)} ตาของ ${esc(p.name)}`;
    $('#message').textContent = S.log[0] || 'กดทอยเต๋าเพื่อเริ่มเกม';
    $('#where').textContent = `อยู่ที่ ${TILES[shownPos[S.turn]].name}`;
    S.dice.forEach((n, i) => setDie(document.querySelectorAll('.die')[i], n));
    renderActions();
    renderTokens();
  }

  function renderActions() {
    const box = $('#actions');
    box.innerHTML = '';
    $('#btn-lands').disabled = busy;
    if (busy) return;
    const p = G.cur(S);
    const add = (label, fn, primary, disabled) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (primary ? ' primary' : '');
      b.textContent = label;
      b.disabled = !!disabled;
      b.onclick = fn;
      box.append(b);
    };
    if (S.phase === 'over') { add('ดูผลคะแนน', showWinner, true); return; }
    if (p.bot) { box.textContent = '🤖 กำลังคิด…'; return; }
    const here = p.pos;
    if (S.phase === 'roll') {
      add('🎲 ทอยเต๋า', doRoll, true);
      if (p.jail) {
        add(`ประกันตัว ${baht(G.BAIL)}`, () => act(() => G.leaveJail(S, 'pay')), false, p.cash < G.BAIL);
        if (p.passes) add('🎫 ใช้บัตร', () => act(() => G.leaveJail(S, 'pass')));
      }
    } else if (S.phase === 'buy') {
      add('📜 ดูโฉนด / ซื้อ', offer, true);
      add('ไม่ซื้อ', () => act(() => G.skip(S)));
    } else if (S.phase === 'card') {
      add('🃏 เปิดการ์ด', showCard, true);
    } else if (S.phase === 'debt') {
      const need = G.total(S.debt.payees);
      if (p.cash >= need) add(`จ่าย ${baht(need)}`, () => act(() => G.settle(S)), true);
      else if (G.canRaise(S)) {
        add(`ต้องจ่าย ${baht(need)}: เลือกขาย`, () => lands(S.turn), true);
        add('ขายให้อัตโนมัติ', () => act(() => G.autoSettle(S)));
      } else add('💸 ล้มละลาย', () => act(() => G.autoSettle(S)), true);
    } else if (S.phase === 'end') {
      const offerBuild = S.canBuild === here && G.canBuild(S, here);
      if (offerBuild) add(`🏗️ สร้าง${G.LEVEL_NAMES[S.owned[here].level + 1]} (${baht(G.buildCost(here))})`, () => { act(() => G.build(S, here)); sfx.good(); }, true);
      add(S.again && !p.jail && !p.out ? '🎲 แต้มคู่! ทอยอีก' : 'จบตา ➜', nextTurn, !offerBuild);
    }
  }

  function save() {
    store.set('save', S && S.phase !== 'over' ? { state: S, at: Date.now() } : null);
  }
  function act(fn) {
    if (busy) return;
    fn();
    save();
    render();
    scheduleBot();
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function animate(events) {
    const mine = session;
    for (const e of events) {
      if (e.type === 'dice') {
        sfx.dice();
        const dice = document.querySelectorAll('.die');
        dice.forEach((d) => d.classList.add('rolling'));
        for (let i = 0; i < 6; i++) {
          dice.forEach((d) => setDie(d, 1 + Math.floor(Math.random() * 6)));
          await wait(90);
        }
        if (mine !== session) return;
        dice.forEach((d, i) => { d.classList.remove('rolling'); setDie(d, e.dice[i]); });
        await wait(250);
      } else if (e.type === 'move') {
        const dir = e.forward === false ? -1 : 1;
        if (e.jump) { shownPos[e.player] = e.to; sfx.bad(); renderTokens(); await wait(400); }
        while (shownPos[e.player] !== e.to) {
          if (mine !== session) return;
          shownPos[e.player] = (shownPos[e.player] + dir + TILES.length) % TILES.length;
          sfx.step();
          renderTokens();
          await wait(150);
        }
      } else if (e.type === 'money') {
        (e.amount > 0 ? sfx.good : sfx.bad)();
        floatMoney(e.player, e.amount);
      }
      if (mine !== session) return;
    }
  }

  function floatMoney(id, amount) {
    const el = document.createElement('b');
    el.className = 'float ' + (amount > 0 ? 'plus' : 'minus');
    el.textContent = `${S.players[id].name} ${amount > 0 ? '+' : '−'}${baht(Math.abs(amount))}`;
    $('#floats').append(el);
    setTimeout(() => el.remove(), 1800);
  }

  // รันคำสั่งเอนจินที่มีการเคลื่อนไหว
  async function play(fn) {
    if (busy) return;
    busy = true;
    const mine = session;
    const events = fn();
    save();
    renderActions();
    await animate(events);
    if (mine !== session) return;
    busy = false;
    shownPos = S.players.map((p) => p.pos);
    render();
    prompt();
  }
  // เปิดหน้าต่างที่ต้องให้ผู้เล่นตัดสินใจต่อ
  function prompt() {
    if (S.phase === 'card') showCard();
    else if (S.phase === 'buy' && !G.cur(S).bot) offer();
    else scheduleBot();
  }
  const doRoll = () => play(() => G.roll(S));

  function offer() {
    const p = G.cur(S);
    const t = TILES[p.pos];
    modal(`${deed(p.pos)}<p>เงินสดของคุณ ${baht(p.cash)}</p>`, [
      [`ซื้อ ${baht(t.price)}`, () => { act(() => G.buy(S)); sfx.good(); }, true],
      ['ไม่ซื้อ', () => act(() => G.skip(S))],
    ]);
  }
  function showCard() {
    const c = G.cardData(S.card);
    const p = G.cur(S);
    const luck = S.card.kind === 'luck';
    const stake = c.gain ? `รับ ${baht(c.gain)}` : c.lose ? `จ่าย ${baht(c.lose)}` : c.each ? `รับคนละ ${baht(c.each)}`
      : c.give ? `ให้คนละ ${baht(c.give)}` : c.repair ? `ระดับละ ${baht(c.repair)}` : '';
    beep([500, 700, 900], 0.06);
    modal(`<div class="flip ${S.card.kind}"><div class="big">${luck ? '❓' : '💌'}</div><h2>${luck ? 'เสี่ยงโชค' : 'ดวงชะตา'}</h2>
      <p>${chip(p)} <b>${esc(p.name)}</b></p><p class="card-text">${esc(c.text)}</p><p><b>${stake}</b></p></div>`,
    [['ตกลง', () => play(() => G.resolveCard(S)), true]], true);
  }

  function nextTurn() {
    act(() => G.endTurn(S));
    if (S.phase === 'over') showWinner();
  }

  function showWinner() {
    const w = S.players[S.winner];
    const list = G.ranking(S).map(({ p, worth }, i) => `<li>${['🥇', '🥈', '🥉'][i] || i + 1 + '.'} ${chip(p)} ${esc(p.name)} : ${p.out ? 'ล้มละลาย' : baht(worth)}</li>`).join('');
    sfx.good();
    firework(5);
    setTimeout(() => firework(4), 700);
    modal(`<div class="big">🏆</div><h2>${esc(w.name)} เป็นเศรษฐี!</h2><p>${esc(S.reason)}</p><ul class="rank">${list}</ul>`,
    [['กลับหน้าแรก', goHome, true], ['ดูกระดาน']]);
  }

  function scheduleBot() {
    clearTimeout(botTimer);
    if (!S || busy || dialog.open || S.phase === 'over' || !G.cur(S).bot) return;
    botTimer = setTimeout(() => {
      const p = G.cur(S);
      // สร้างตึกเมื่อยังเหลือเงินสำรอง
      if (S.phase === 'roll' || S.phase === 'end') {
        const i = G.propsOf(S, p.id).find((j) => G.canBuild(S, j) && p.cash - G.buildCost(j) >= 2000);
        if (i !== undefined) { act(() => G.build(S, i)); return; }
      }
      if (S.phase === 'roll') {
        if (p.jail && p.passes) act(() => G.leaveJail(S, 'pass'));
        else if (p.jail && p.cash > 4000) act(() => G.leaveJail(S, 'pay'));
        else doRoll();
      } else if (S.phase === 'buy') act(() => (p.cash - TILES[p.pos].price >= 1000 ? G.buy(S) : G.skip(S)));
      else if (S.phase === 'card') showCard();
      else if (S.phase === 'debt') act(() => G.autoSettle(S));
      else if (S.phase === 'end') nextTurn();
    }, 900);
  }

  /* ---------- หน้าจอ ---------- */
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== id; });
    scrollTo(0, 0);
  }
  function goHome() {
    session++;
    busy = false;
    clearTimeout(botTimer);
    save();
    S = null;
    $('#btn-continue').hidden = !store.get('save', null);
    show('home');
  }
  let wakeLock = null;
  const keepAwake = async () => {
    try { if (S && !document.hidden) wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* ไม่รองรับ */ }
  };
  document.addEventListener('visibilitychange', keepAwake);

  function enterGame(state) {
    session++;
    busy = false;
    S = state;
    shownPos = S.players.map((p) => p.pos);
    applyNames();
    buildBoard();
    show('game');
    render();
    save();
    keepAwake();
    prompt();
  }

  /* ---------- ตั้งค่าผู้เล่น ---------- */
  let roster = store.get('roster', [{ name: 'ผู้เล่น 1' }, { name: 'ผู้เล่น 2', bot: true }]);
  function renderRoster() {
    $('#player-rows').innerHTML = roster.map((r, i) => `<div class="player-row" data-i="${i}">
      <span class="pawn">${ART.pawn(COLORS[i])}</span>
      <input type="text" maxlength="14" value="${esc(r.name)}" placeholder="ชื่อผู้เล่น ${i + 1}" aria-label="ชื่อผู้เล่น ${i + 1}">
      <label><input type="checkbox"${r.bot ? ' checked' : ''}> บอท</label>
      <button type="button" class="btn small" aria-label="ลบผู้เล่น"${roster.length <= 2 ? ' disabled' : ''}>✕</button></div>`).join('');
    $('#btn-add').hidden = roster.length >= 6;
  }
  function readRoster() {
    roster = [...document.querySelectorAll('.player-row')].map((row) => ({
      name: row.querySelector('input[type=text]').value.trim(),
      bot: row.querySelector('input[type=checkbox]').checked,
    }));
  }
  $('#player-rows').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    readRoster();
    roster.splice(+b.closest('.player-row').dataset.i, 1);
    renderRoster();
  });
  $('#btn-add').onclick = () => {
    readRoster();
    roster.push({ name: '' });
    renderRoster();
  };
  $('#setup-form').onsubmit = (e) => {
    e.preventDefault();
    readRoster();
    const f = e.target.elements;
    const limit = f.limit.value;
    const opt = {
      minutes: limit[0] === 'm' ? +limit.slice(1) : 0,
      rounds: limit[0] === 'r' ? +limit.slice(1) : 0,
      startCash: +f.cash.value, jackpot: f.jackpot.checked,
    };
    store.set('roster', roster);
    enterGame(G.newGame(roster.map((r, i) => ({ ...r, name: r.name || `ผู้เล่น ${i + 1}`, color: COLORS[i] })), opt));
  };

  /* ---------- เมนู ---------- */
  const RULES = `<h2>📖 วิธีเล่น</h2><ul class="text">
    <li>ทอยเต๋าเดินรอบกระดาน ผ่านจุดเริ่มต้นรับ ${baht(G.GO_BONUS)}</li>
    <li>ตกที่ดินว่าง ซื้อแล้วรับโฉนด คนอื่นมาตกต้องจ่ายค่าเช่า</li>
    <li>สร้างตึก 4 ระดับ: บ้าน → ตึกแถว → คอนโด → โรงแรม ค่าเช่าสูงขึ้นมาก</li>
    <li>สร้างได้เมื่อเดินมาตกที่ดินตัวเอง หรือสร้างได้ทุกตาถ้ามีครบสี</li>
    <li>ช่องเสี่ยงโชคและดวงชะตา ต้องเปิดการ์ด</li>
    <li>ติดคุก: จ่ายประกันตัว ใช้บัตร หรือลุ้นแต้มคู่ (ครบ 3 ตาจ่ายประกัน)</li>
    <li>ทอยแต้มคู่ได้ทอยอีก คู่ 3 ครั้งติดเข้าคุก</li>
    <li>เงินไม่พอจ่าย ต้องขายตึกหรือที่ดินครึ่งราคา ขายหมดยังไม่พอคือล้มละลาย</li>
    <li>เมื่อจบเกม คนที่เงินสด + ทรัพย์สินมากที่สุดชนะ</li>
  </ul>`;
  $('#btn-rules').onclick = () => modal(RULES);
  $('#btn-new').onclick = () => {
    const start = () => { renderRoster(); show('setup'); };
    if (store.get('save', null)) modal('<p class="card-text">เริ่มใหม่จะทับเกมที่ค้างไว้</p>', [['เริ่มใหม่', start, true], ['ยกเลิก']]);
    else start();
  };
  $('#btn-continue').onclick = () => {
    const saved = store.get('save', null);
    if (!saved) return;
    saved.state.startedAt += Date.now() - saved.at; // ไม่นับเวลาที่พักไว้
    enterGame(saved.state);
  };
  document.querySelectorAll('[data-home]').forEach((b) => { b.onclick = goHome; });
  $('#btn-menu').onclick = () => modal('<h2>พักเกม</h2><p>เกมถูกบันทึกอัตโนมัติ</p>', [
    ['เล่นต่อ', null, true], ['วิธีเล่น', () => modal(RULES)], ['กลับหน้าแรก', goHome],
    ['จบเกมตอนนี้', () => modal('<p class="card-text">จบเกมและนับทรัพย์สินเลย?</p>', [['นับเงิน', () => {
      session++; busy = false; clearTimeout(botTimer);
      shownPos = S.players.map((p) => p.pos);
      G.finish(S, 'ตกลงจบเกม'); save(); render(); showWinner();
    }, true], ['ยกเลิก']])],
  ]);
  const soundIcon = () => { $('#btn-sound').textContent = muted ? '🔇' : '🔊'; };
  $('#btn-sound').onclick = () => { muted = !muted; store.set('muted', muted); soundIcon(); };
  soundIcon();
  $('#btn-full').hidden = !document.documentElement.requestFullscreen;
  $('#btn-full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
  $('#players').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) lands(+b.dataset.p);
  });

  $('#btn-lands').onclick = () => lands(S.turn);

  $('#btn-names').onclick = () => {
    const custom = store.get('names', {});
    const rows = TILES.map((t, i) => (t.group ? `<div class="name-row" style="--c:${GROUPS[t.group].color}">
      <input type="text" maxlength="18" data-i="${i}" value="${esc(custom[i] || '')}" placeholder="${esc(DEFAULT_NAMES[i])}"></div>` : '')).join('');
    modal(`<h2>ตั้งชื่อที่ดินเอง</h2><p>เว้นว่าง = ใช้ชื่อเดิม</p>${rows}`, [['บันทึก', () => {
      const next = {};
      document.querySelectorAll('.name-row input').forEach((el) => { if (el.value.trim()) next[el.dataset.i] = el.value.trim(); });
      store.set('names', next);
      applyNames();
    }, true], ['ยกเลิก']]);
  };

  /* ---------- ติดตั้ง / ออฟไลน์ ---------- */
  let installPrompt = null;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('#btn-install').hidden = !!standalone;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
  addEventListener('appinstalled', () => { $('#btn-install').hidden = true; });
  $('#btn-install').onclick = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
    } else {
      modal(`<h2>📲 ติดตั้งเป็นแอป</h2><ul class="text">
        <li><b>iPhone / iPad:</b> เปิดด้วย Safari กดปุ่มแชร์ แล้วเลือก "เพิ่มไปยังหน้าจอโฮม"</li>
        <li><b>Android:</b> เปิดด้วย Chrome กดเมนู ⋮ แล้วเลือก "ติดตั้งแอป"</li>
        <li><b>คอมพิวเตอร์:</b> ใน Chrome หรือ Edge กดไอคอนติดตั้งที่แถบที่อยู่เว็บ</li></ul>`);
    }
  };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  $('#hero-art').innerHTML = ART.cover();

  new ResizeObserver(() => { if (S) renderTokens(); }).observe($('#board'));
  $('#btn-continue').hidden = !store.get('save', null);
})();
