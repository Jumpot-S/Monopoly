(function () {
  const { GROUPS, TILES } = DATA;
  const G = Game;
  const $ = (q) => document.querySelector(q);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const fmt = (n) => Math.round(n).toLocaleString('th-TH');
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('ny.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { v === null ? localStorage.removeItem('ny.' + k) : localStorage.setItem('ny.' + k, JSON.stringify(v)); } catch { /* โหมดส่วนตัว */ } },
  };
  const TOKENS = ['🐯', '🐰', '🐶', '🐱', '🐼', '🦊', '🐸', '🐵'];
  const COLORS = ['#e8445a', '#2f8fe0', '#2faa62', '#f5912d', '#9b59d0', '#d6559f'];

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
    if (i <= 9) return [10, 10 - i];
    if (i <= 18) return [10 - (i - 9), 1];
    if (i <= 27) return [1, 1 + (i - 18)];
    return [1 + (i - 27), 10];
  }
  function buildBoard() {
    $('#board').querySelectorAll('.tile').forEach((e) => e.remove());
    TILES.forEach((t, i) => {
      const el = document.createElement('button');
      const [r, c] = cellOf(i);
      el.type = 'button';
      el.className = `tile ${t.type}${i % 9 === 0 ? ' corner' : ''}`;
      el.dataset.i = i;
      el.style.gridArea = `${r} / ${c}`;
      if (t.group) el.style.setProperty('--c', GROUPS[t.group].color);
      el.setAttribute('aria-label', t.name);
      el.innerHTML = `${t.group ? '<span class="band"></span>' : ''}<span class="ico">${t.icon}</span><span class="nm">${esc(t.name)}</span>${t.price ? '<span class="pr"></span>' : ''}`;
      el.onclick = () => tileInfo(i);
      $('#board').insertBefore(el, $('#center'));
    });
  }
  function tileInfo(i) {
    if (locked) return;
    const t = TILES[i];
    const about = {
      go: `เดินผ่านรับของขวัญ +${G.START_BONUS} แต้ม`,
      dish: `ถ้าติดเวร: ร้องเพลง 1 ท่อน จ่าย ${G.DISH_FEE} แต้ม ใช้บัตรพ้นเวร หรือทอยให้ได้แต้มคู่`,
      park: 'พักผ่อนรอเคานต์ดาวน์ (ถ้าเปิดการ์ดภารกิจไว้ จะได้จั่ว 1 ใบ)',
      goto: 'ไปล้างจานทันที ไม่ได้โบนัสจุดเริ่มต้น',
      gift: 'จั่วการ์ดของขวัญปีใหม่',
      fate: 'จั่วการ์ดคำทำนายดวงชะตา',
    };
    let html = `<div class="big">${t.icon}</div><h2>${esc(t.name)}</h2>`;
    if (t.type !== 'prop') html += `<p>${about[t.type]}</p>`;
    else {
      const own = S.owned[i];
      const base = Math.round(t.price / 50) * 10;
      html += `<p style="color:${GROUPS[t.group].color};font-weight:600">${GROUPS[t.group].name}</p>
        <p>ราคา ${fmt(t.price)} · เพิ่มความทรงจำครั้งละ ${fmt(G.upgradeCost(i))}</p>
        <p>ค่าเยี่ยมชม: ${[1, 2, 3, 4.5].map((m, l) => `${l}⭐ ${fmt(Math.round(base * m / 10) * 10)}`).join(' · ')}</p>
        <p><small>สะสมครบสีเดียวกัน ค่าเยี่ยมชม ×1.5</small></p>
        <p>${own ? `ของ <b>${esc(S.players[own.owner].name)}</b> ${'⭐'.repeat(own.level)} · ค่าเยี่ยมชมตอนนี้ ${fmt(G.rentOf(S, i))}` : 'ยังไม่มีเจ้าของ'}</p>`;
    }
    modal(html);
  }
  function playerInfo(p) {
    if (locked) return;
    const mine = G.propsOf(S, p.id);
    modal(`<div class="big">${p.token}</div><h2>${esc(p.name)}</h2>
      <p>แต้มในมือ ${fmt(p.cash)} · รวมของสะสม ${fmt(G.worth(S, p.id))}</p>
      <ul class="text">${mine.map((i) => `<li>${TILES[i].icon} ${esc(TILES[i].name)} ${'⭐'.repeat(S.owned[i].level)}</li>`).join('') || '<li>ยังไม่มีของสะสม</li>'}</ul>`);
  }

  function renderTokens() {
    const layer = $('#tokens');
    const board = $('#board');
    while (layer.children.length < S.players.length) layer.append(document.createElement('div'));
    while (layer.children.length > S.players.length) layer.lastChild.remove();
    S.players.forEach((p, id) => {
      const el = layer.children[id];
      const at = shownPos[id];
      const tile = board.querySelector(`[data-i="${at}"]`);
      const mates = shownPos.map((x, j) => (x === at ? j : -1)).filter((j) => j >= 0);
      const k = mates.indexOf(id);
      const spread = mates.length > 1 ? tile.offsetWidth * 0.24 : 0;
      const dx = spread * ((k % 3) - (Math.min(mates.length, 3) - 1) / 2);
      const dy = mates.length > 3 ? spread * (k < 3 ? -1 : 1) : 0;
      el.className = 'token' + (id === S.turn ? ' active' : '');
      el.style.setProperty('--c', p.color);
      el.textContent = p.token;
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
      (S.opt.minutes ? ` · ${left ? `เหลือ ${left} นาที` : 'รอบสุดท้าย!'}` : '') +
      (S.opt.target ? ` · เป้า ${fmt(S.opt.target)}` : '');
    document.querySelectorAll('.tile').forEach((el) => {
      const i = +el.dataset.i;
      const t = TILES[i];
      const own = S.owned[i];
      el.classList.toggle('owned', !!own);
      el.classList.toggle('here', shownPos[S.turn] === i);
      if (own) el.style.setProperty('--own', S.players[own.owner].color);
      if (t.price) el.querySelector('.pr').textContent = own ? S.players[own.owner].token + '★'.repeat(own.level) : t.price;
    });
    $('#players').innerHTML = S.players.map((q) => `<li class="${q.id === S.turn ? 'active' : ''}"><button type="button" data-p="${q.id}" style="--c:${q.color}">
      <b>${q.token} ${esc(q.name)}${q.bot ? ' 🤖' : ''}</b>${fmt(q.cash)} แต้ม
      <small>รวม ${fmt(G.worth(S, q.id))}${q.jail ? ' · 🧽' : ''}${q.passes ? ` · 🎫×${q.passes}` : ''}</small></button></li>`).join('');
    $('#log').innerHTML = S.log.map((l) => `<li>${esc(l)}</li>`).join('');
    $('#turn-name').textContent = `${p.token} ตาของ ${p.name}`;
    $('#message').textContent = S.log[0] || 'สวัสดีปีใหม่! กดทอยเต๋าเพื่อเริ่ม';
    const here = TILES[shownPos[S.turn]];
    $('#where').textContent = `อยู่ที่ ${here.icon} ${here.name}`;
    S.dice.forEach((n, i) => setDie(document.querySelectorAll('.die')[i], n));
    renderActions();
    renderTokens();
  }

  function renderActions() {
    const box = $('#actions');
    box.innerHTML = '';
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
    const t = TILES[p.pos];
    if (S.phase === 'roll') {
      add(p.jail ? '🎲 ลุ้นแต้มคู่' : '🎲 ทอยเต๋า', doRoll, true);
      if (p.jail) {
        add('🎵 ร้องเพลงแล้วพ้น', () => act(() => G.leaveDish(S, 'sing')));
        add(`จ่าย ${G.DISH_FEE}`, () => act(() => G.leaveDish(S, 'pay')), false, p.cash < G.DISH_FEE);
        if (p.passes) add('🎫 ใช้บัตร', () => act(() => G.leaveDish(S, 'pass')));
      }
    } else if (S.phase === 'buy') {
      add(`สะสม ${t.name} (${fmt(t.price)})`, () => act(() => { G.buy(S); sfx.good(); }), true);
      add('ไม่เอา', () => act(() => G.skip(S)));
    } else if (S.phase === 'upgrade') {
      add(`⭐ เพิ่มความทรงจำ (${fmt(G.upgradeCost(p.pos))})`, () => act(() => { G.upgrade(S); sfx.good(); }), true);
      add('ไว้ก่อน', () => act(() => G.skip(S)));
    } else if (S.phase === 'card' || S.phase === 'mission') {
      add('🃏 เปิดการ์ด', showCard, true);
    } else if (S.phase === 'end') {
      const again = S.dice[0] === S.dice[1] && !p.jail && !S.doubles;
      add(again ? '🎲 แต้มคู่! เล่นต่อ' : 'จบตา ➜', nextTurn, true);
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
      } else if (e.type === 'bonus') { sfx.good(); firework(); }
      else if (e.type === 'rent') sfx.bad();
      if (mine !== session) return;
    }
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
    if (S.phase === 'card' || S.phase === 'mission') showCard();
    else scheduleBot();
  }
  const doRoll = () => play(() => G.roll(S));

  function showCard() {
    const c = G.cardData(S.card);
    const p = G.cur(S);
    const mission = S.phase === 'mission';
    const title = mission ? `🥳 ภารกิจปาร์ตี้ · ${c.cat}` : S.card.kind === 'gift' ? '🎁 การ์ดของขวัญปีใหม่' : '🔮 คำทำนายดวงชะตา';
    let stake = '';
    if (mission) stake = `สำเร็จ +${c.win} · สละสิทธิ์ −${c.skip}`;
    else if (c.challenge) stake = `ทำสำเร็จ +${c.gain}${c.penalty ? ` · ไม่ทำ −${c.penalty}` : ''}`;
    else if (c.gain) stake = `+${c.gain} แต้ม`;
    else if (c.lose) stake = `−${c.lose} แต้ม`;
    else if (c.fromAll) stake = `รับจากทุกคน คนละ ${c.fromAll}`;
    else if (c.toAll) stake = `ให้ทุกคน คนละ ${c.toAll}`;
    else if (c.toPoorest) stake = `มอบ ${c.toPoorest} แต้ม`;
    else if (c.allGain) stake = `ทุกคน +${c.allGain}`;
    const html = `<p>${title}</p><p>${p.token} <b>${esc(p.name)}</b></p><p class="card-text">${esc(c.text)}</p><p><b>${stake}</b></p>`;
    const done = (choice) => () => {
      const good = choice.success === false ? false : !(c.lose || c.toAll || c.dish || c.toPoorest);
      (good ? sfx.good : sfx.bad)();
      if (good) firework();
      play(() => G.resolveCard(S, choice));
    };
    const needsTest = mission || c.challenge;
    if (c.who) {
      const who = c.who === 'youngest' ? 'ใครอายุน้อยสุด?' : 'ใครอาวุโสสุด?';
      modal(`${html}<p>${who}</p>`, S.players.map((q) => [`${q.token} ${q.name}`, done({ target: q.id })]), true);
    } else if (needsTest && p.bot) {
      const success = Math.random() < 0.75;
      modal(`${html}<p>🤖 บอท${success ? 'ทำสำเร็จ!' : 'ขอสละสิทธิ์'}</p>`, [['รับทราบ', done({ success }), true]], true);
    } else if (needsTest) {
      modal(html, [['✅ ทำสำเร็จ', done({ success: true }), true], ['ขอสละสิทธิ์', done({ success: false })]], true);
    } else {
      modal(html, [['รับทราบ', done({}), true]], true);
    }
  }

  function nextTurn() {
    act(() => G.endTurn(S));
    if (S.phase === 'over') showWinner();
  }

  function showWinner() {
    const w = S.players[S.winner];
    const list = G.ranking(S).map(({ p, worth }, i) => `<li>${['🥇', '🥈', '🥉'][i] || i + 1 + '.'} ${p.token} ${esc(p.name)} — ${fmt(worth)}</li>`).join('');
    sfx.good();
    firework(5);
    setTimeout(() => firework(4), 700);
    setTimeout(() => firework(6), 1400);
    modal(`<div class="big">🏆</div><h2>${w.token} ${esc(w.name)} ชนะ!</h2><p>${esc(S.reason)}</p>
      <ul class="text" style="list-style:none">${list}</ul><p>🎊 สวัสดีปีใหม่ทุกคน! ผู้ชนะได้เลือกของขวัญจับฉลากก่อนเลย</p>`,
    [['กลับหน้าแรก', goHome, true], ['ดูกระดาน']]);
  }

  function scheduleBot() {
    clearTimeout(botTimer);
    if (!S || busy || dialog.open || S.phase === 'over' || !G.cur(S).bot) return;
    botTimer = setTimeout(() => {
      const p = G.cur(S);
      if (S.phase === 'roll') {
        if (p.jail && p.passes) act(() => G.leaveDish(S, 'pass'));
        else if (p.jail && p.cash > 800) act(() => G.leaveDish(S, 'pay'));
        else doRoll();
      } else if (S.phase === 'buy') act(() => (p.cash - TILES[p.pos].price >= 200 ? G.buy(S) : G.skip(S)));
      else if (S.phase === 'upgrade') act(() => (p.cash - G.upgradeCost(p.pos) >= 500 ? G.upgrade(S) : G.skip(S)));
      else if (S.phase === 'card' || S.phase === 'mission') showCard();
      else if (S.phase === 'end') nextTurn();
    }, 1000);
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
    if (S.phase === 'card' || S.phase === 'mission') showCard();
    else scheduleBot();
  }

  /* ---------- ตั้งค่าผู้เล่น ---------- */
  let roster = store.get('roster', [{ name: 'พ่อ' }, { name: 'แม่' }, { name: 'ลูก' }]);
  function renderRoster() {
    $('#player-rows').innerHTML = roster.map((r, i) => `<div class="player-row" data-i="${i}">
      <select aria-label="ตัวเดิน">${TOKENS.map((t) => `<option${t === (r.token || TOKENS[i]) ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <input type="text" maxlength="14" value="${esc(r.name)}" placeholder="ชื่อผู้เล่น ${i + 1}" aria-label="ชื่อผู้เล่น ${i + 1}">
      <label><input type="checkbox"${r.bot ? ' checked' : ''}> บอท</label>
      <button type="button" class="btn small" aria-label="ลบผู้เล่น"${roster.length <= 2 ? ' disabled' : ''}>✕</button></div>`).join('');
    $('#btn-add').hidden = roster.length >= 6;
  }
  function readRoster() {
    roster = [...document.querySelectorAll('.player-row')].map((row) => ({
      token: row.querySelector('select').value,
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
    const token = TOKENS.find((t) => !roster.some((r) => r.token === t));
    roster.push({ name: '', token });
    renderRoster();
  };
  $('#setup-form').onsubmit = (e) => {
    e.preventDefault();
    readRoster();
    const f = e.target.elements;
    const err = $('#setup-error');
    if (new Set(roster.map((r) => r.token)).size < roster.length) { err.textContent = 'ตัวเดินซ้ำกัน เลือกคนละตัวนะ'; return; }
    const opt = { rounds: +f.rounds.value, target: +f.target.value, minutes: +f.minutes.value, missions: f.missions.checked };
    if (!opt.rounds && !opt.target && !opt.minutes) { err.textContent = 'เลือกวิธีจบเกมอย่างน้อย 1 อย่าง'; return; }
    err.textContent = '';
    store.set('roster', roster);
    enterGame(G.newGame(roster.map((r, i) => ({ ...r, name: r.name || `ผู้เล่น ${i + 1}`, color: COLORS[i] })), opt));
  };

  /* ---------- เมนู ---------- */
  const RULES = `<h2>📖 วิธีเล่น</h2><ul class="text">
    <li>ผลัดกันทอยเต๋า 2 ลูก เครื่องเดียวเล่นได้ 2–6 คน ส่งต่อกันได้เลย</li>
    <li>ตกช่องว่าง ใช้แต้มความสุข (HP) สะสมความทรงจำได้</li>
    <li>ตกช่องตัวเอง เพิ่มความทรงจำได้สูงสุด 3⭐ ค่าเยี่ยมชมจะสูงขึ้น</li>
    <li>ตกช่องคนอื่น จ่ายค่าเยี่ยมชม สะสมครบสีได้ ×1.5</li>
    <li>ผ่านจุดเริ่มต้นรับ ${G.START_BONUS} แต้ม</li>
    <li>ทอยได้แต้มคู่ เล่นต่ออีก 1 ครั้ง</li>
    <li>แต้มไม่พอจ่าย ระบบขายคืนของสะสมครึ่งราคา ไม่มีใครตกรอบ</li>
    <li>จบเกมเมื่อครบรอบ ครบเวลา หรือมีคนถึงเป้า ใครแต้ม + ของสะสมมากสุดชนะ</li>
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
    ['จบเกมตอนนี้', () => modal('<p class="card-text">จบเกมและนับแต้มเลย?</p>', [['นับแต้ม', () => {
      session++; busy = false; clearTimeout(botTimer);
      shownPos = S.players.map((p) => p.pos);
      G.finish(S, 'ช่วยกันจบเกม'); save(); render(); showWinner();
    }, true], ['ยกเลิก']])],
  ]);
  const soundIcon = () => { $('#btn-sound').textContent = muted ? '🔇' : '🔊'; };
  $('#btn-sound').onclick = () => { muted = !muted; store.set('muted', muted); soundIcon(); };
  soundIcon();
  $('#btn-full').hidden = !document.documentElement.requestFullscreen;
  $('#btn-full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
  $('#players').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) playerInfo(S.players[+b.dataset.p]);
  });

  $('#btn-names').onclick = () => {
    const custom = store.get('names', {});
    const rows = TILES.map((t, i) => (t.group ? `<div class="name-row" style="--c:${GROUPS[t.group].color}">${t.icon}
      <input type="text" maxlength="18" data-i="${i}" value="${esc(custom[i] || '')}" placeholder="${esc(DEFAULT_NAMES[i])}"></div>` : '')).join('');
    modal(`<h2>ชื่อช่องของบ้านเรา</h2><p>เว้นว่าง = ใช้ชื่อเดิม</p>${rows}`, [['บันทึก', () => {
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

  function countdown() {
    const now = new Date();
    if (now.getMonth() === 0 && now.getDate() <= 15) { $('#countdown').textContent = `🎊 สวัสดีปีใหม่ ${now.getFullYear() + 543}! 🎊`; return; }
    let s = Math.floor((new Date(now.getFullYear() + 1, 0, 1) - now) / 1000);
    const d = Math.floor(s / 86400);
    s %= 86400;
    const two = (n) => String(n).padStart(2, '0');
    $('#countdown').textContent = `อีก ${d} วัน ${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)} ถึงปีใหม่`;
  }
  countdown();
  setInterval(() => { if (!$('#home').hidden) countdown(); }, 1000);

  new ResizeObserver(() => { if (S) renderTokens(); }).observe($('#board'));
  $('#btn-continue').hidden = !store.get('save', null);
})();
