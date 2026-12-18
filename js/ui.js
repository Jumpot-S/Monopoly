import { createBoard } from './board3d.js';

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
  let B = null; // ฉาก 3D
  let glFailed = false;
  let seats = []; // โฮสต์: การเชื่อมต่อของผู้เล่นแต่ละคน (index เดียวกับ S.players)
  let lobby = null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ออนไลน์: เฉพาะผู้เล่นตาปัจจุบันที่ควบคุมได้ ออฟไลน์: ทุกคนในเครื่องเดียว
  const canControl = () => Net.role === 'off' || S.turn === Net.me;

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
  let modalKind = null; // card | offer = หน้าต่างที่ปิดเองเมื่อสถานะเกมเดินต่อ
  let refresher = null; // เรียกซ้ำเพื่อวาดหน้าต่างใหม่หลังสถานะเปลี่ยน
  dialog.addEventListener('cancel', (e) => { if (locked) e.preventDefault(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog && !locked) dialog.close(); });
  dialog.addEventListener('close', () => { modalKind = null; refresher = null; if (S) scheduleBot(); });

  // buttons: [ข้อความ, ฟังก์ชัน, เป็นปุ่มหลักไหม]
  function modal(html, buttons = [['ปิด']], lock = false, kind = null) {
    locked = lock;
    modalKind = kind;
    refresher = null;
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
    modalKind = kind;
  }
  function closeModal() { locked = false; if (dialog.open) dialog.close(); }
  const refreshModal = () => { if (dialog.open && refresher) { const f = refresher; f(); } };

  /* ---------- ฉาก 3D ---------- */
  function ensureBoard() {
    if (B || glFailed) return B;
    try {
      B = createBoard($('#gl'), TILES, GROUPS);
      B.onPick = (i) => tileInfo(i);
      const fit = () => { const r = $('#stage').getBoundingClientRect(); B.resize(r.width, r.height); };
      new ResizeObserver(fit).observe($('#stage'));
      fit();
    } catch (err) {
      glFailed = true;
      $('#gl-error').hidden = false;
      console.error(err);
    }
    return B;
  }
  function sync3d() {
    if (!B) return;
    B.setOwners(S.owned, S.players);
    B.setPawns(S.players, shownPos);
    B.setHere(shownPos[S.turn]);
    B.setActive(S.phase === 'over' ? -1 : S.turn);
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


  const myTurn = () => !busy && canControl() && !G.cur(S).bot && ['roll', 'end', 'debt', 'buy'].includes(S.phase);
  const sellLabel = (i) => (S.owned[i].level ? `ขายตึก +${baht(G.buildCost(i) / 2)}` : `ขายที่ดิน +${baht(TILES[i].price / 2)}`);

  function manageButtons(root) {
    root.querySelectorAll('[data-build],[data-sell]').forEach((b) => {
      b.onclick = () => {
        const { build } = b.dataset;
        dispatch(build !== undefined ? 'build' : 'sell', +(build ?? b.dataset.sell));
      };
    });
  }
  const manageRow = (i, p) => `${G.canBuild(S, i) ? `<button type="button" class="btn small primary" data-build="${i}">🏗️ สร้าง${G.LEVEL_NAMES[S.owned[i].level + 1]} ${baht(G.buildCost(i))}</button>` : ''}
    <button type="button" class="btn small" data-sell="${i}">${sellLabel(i)}</button>`;

  function tileInfo(i) {
    if (locked || !S) return;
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
    const draw = () => {
      const mine = myTurn() && S.owned[i]?.owner === S.turn;
      modal(`${deed(i)}${mine ? `<div class="row">${manageRow(i)}</div>` : ''}`);
      manageButtons($('#dialog-body'));
      refresher = () => tileInfo(i);
    };
    draw();
  }

  // รายการโฉนดของผู้เล่นคนหนึ่ง พร้อมปุ่มสร้าง/ขายถ้าเป็นตาของเขา
  function lands(id) {
    if (locked || !S) return;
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
          ${manage ? manageRow(i) : ''}</li>`;
      }).join('') || '<li>ยังไม่มีโฉนด</li>'}</ul>`, [['ปิด']]);
    manageButtons($('#dialog-body'));
    refresher = () => lands(id);
  }

  function render() {
    const p = G.cur(S);
    if (modalKind === 'card' && S.phase !== 'card') closeModal();
    if (modalKind === 'offer' && S.phase !== 'buy') closeModal();
    const left = S.opt.minutes ? Math.max(0, Math.ceil(S.opt.minutes - (Date.now() - S.startedAt) / 60000)) : 0;
    $('#status').textContent = `${Net.role !== 'off' ? '🌐 ' + Net.code + ' · ' : ''}รอบ ${S.round}${S.opt.rounds ? '/' + S.opt.rounds : ''}` +
      (S.opt.minutes ? ` · ${left ? `เหลือ ${left} นาที` : 'รอบสุดท้าย!'}` : '');
    $('#pot').innerHTML = S.opt.jackpot ? `<small>กองกลาง</small>${baht(S.pot)}` : '';
    $('#players').innerHTML = S.players.map((q) => `<li class="${q.id === S.turn ? 'active' : ''}${q.out ? ' out' : ''}"><button type="button" data-p="${q.id}" style="--c:${q.color}">
      <b>${chip(q)} ${esc(q.name)}${q.bot ? ' 🤖' : ''}${Net.role !== 'off' && q.id === Net.me ? ' (คุณ)' : ''}</b><span class="cash">${q.out ? 'ล้มละลาย' : baht(q.cash)}</span>
      <small>โฉนด ${G.propsOf(S, q.id).length} · รวม ${baht(q.out ? 0 : G.worth(S, q.id))}${q.jail ? ' · 🚔' : ''}${q.passes ? ` · 🎫×${q.passes}` : ''}${q.shield ? ` · 🛡️×${q.shield}` : ''}${q.dark > 0 ? ' · 💡ดับ' : ''}</small></button></li>`).join('');
    $('#log').innerHTML = S.log.map((l) => `<li>${esc(l)}</li>`).join('');
    $('#turn-name').innerHTML = `${chip(p)} ตาของ ${esc(p.name)}`;
    $('#message').textContent = S.log[0] || 'กดทอยเต๋าเพื่อเริ่มเกม';
    sync3d();
    renderActions();
  }

  function renderActions() {
    const box = $('#actions');
    gaugeStop();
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
    if (!canControl()) { box.textContent = `⏳ รอ ${p.name}…`; return; }
    const here = p.pos;
    if (S.phase === 'roll') {
      add(p.jail ? '🎲 ทอยเต๋า (ลุ้นแต้มคู่)' : '🎲 สุ่มทอย', () => dispatch('roll'), true);
      if (!p.jail) {
        add('🎯 เลือกคู่/คี่', showGauge);
      }
      if (p.jail) {
        add(`ประกันตัว ${baht(G.BAIL)}`, () => dispatch('jail', 'pay'), false, p.cash < G.BAIL);
        if (p.passes) add('🎫 ใช้บัตร', () => dispatch('jail', 'pass'));
      }
    } else if (S.phase === 'buy') {
      add('📜 ดูโฉนด / ซื้อ', offer, true);
      add('ไม่ซื้อ', () => dispatch('skip'));
    } else if (S.phase === 'card') {
      add('🃏 เปิดการ์ด', showCard, true);
    } else if (S.phase === 'debt') {
      const need = G.total(S.debt.payees);
      if (p.cash >= need) add(`จ่าย ${baht(need)}`, () => dispatch('settle'), true);
      else if (G.canRaise(S)) {
        add(`ต้องจ่าย ${baht(need)}: เลือกขาย`, () => lands(S.turn), true);
        add('ขายให้อัตโนมัติ', () => dispatch('auto'));
      } else add('💸 ล้มละลาย', () => dispatch('auto'), true);
    } else if (S.phase === 'end') {
      const offerBuild = S.canBuild === here && G.canBuild(S, here);
      if (offerBuild) add(`🏗️ สร้าง${G.LEVEL_NAMES[S.owned[here].level + 1]} (${baht(G.buildCost(here))})`, () => dispatch('build', here), true);
      add(S.again && !p.jail && !p.out ? '🎲 แต้มคู่! ทอยอีก' : 'จบตา ➜', () => dispatch('end'), !offerBuild);
    }
  }

  /* ---------- แถบวิ่งเลือกเลขเต๋า ---------- */
  let gaugeRaf = 0;
  let gaugeKey = null;
  let gaugeTimer = 0;
  function gaugeStop() {
    cancelAnimationFrame(gaugeRaf);
    clearTimeout(gaugeTimer);
    gaugeRaf = 0;
    if (gaugeKey) { removeEventListener('keydown', gaugeKey); gaugeKey = null; }
  }
  function showGauge() {
    gaugeStop();
    const W = 56;
    const box = $('#actions');
    box.innerHTML = `<div class="gauge"><p id="g-hint">กดปุ่มค้างไว้ให้แถบวิ่ง แล้วปล่อยให้ตรงเส้นกลาง</p>
      <div class="track"><div class="strip"></div><i class="needle"></i></div>
      <div class="row center"><button type="button" class="orb even">คู่</button><button type="button" class="orb odd">คี่</button></div>
      <div class="row center"><button type="button" class="btn cancel">ยกเลิก</button></div></div>`;
    const track = box.querySelector('.track');
    const strip = box.querySelector('.strip');
    const hint = box.querySelector('#g-hint');
    let running = null;
    let done = false;
    const begin = (parity) => {
      if (running || done) return;
      const nums = parity === 'even' ? [2, 4, 6, 8, 10, 12] : [3, 5, 7, 9, 11];
      strip.innerHTML = Array.from({ length: nums.length * 6 }, (_, k) => `<span style="width:${W}px">${nums[k % nums.length]}</span>`).join('');
      const cells = [...strip.children];
      const loop0 = nums.length * W;
      const t0 = performance.now();
      const start = Math.random() * loop0;
      const speed = 520 + Math.random() * 160; // px/s
      const st = { parity, nums, cells, idx: 0 };
      running = st;
      hint.textContent = 'ปล่อยเมื่อเลขตรงเส้นกลาง!';
      const loop = () => {
        const off = (start + (performance.now() - t0) / 1000 * speed) % loop0;
        strip.style.transform = `translateX(${-off}px)`;
        const k = Math.floor((off + track.clientWidth / 2) / W);
        st.idx = k;
        cells.forEach((c, j) => c.classList.toggle('on', j === k));
        gaugeRaf = requestAnimationFrame(loop);
      };
      loop();
      clearTimeout(gaugeTimer);
      gaugeTimer = setTimeout(release, 8000);
    };
    const release = () => {
      if (!running || done) return;
      done = true;
      const st = running;
      const n = st.nums[st.idx % st.nums.length];
      gaugeStop();
      st.cells[st.idx].classList.remove('on');
      st.cells[st.idx].classList.add('hit');
      hint.textContent = `ได้ ${n}!`;
      sfx.good();
      setTimeout(() => dispatch('roll', n), 600);
    };
    for (const [cls, parity] of [['even', 'even'], ['odd', 'odd']]) {
      const b = box.querySelector('.orb.' + cls);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) {} b.classList.add('held'); begin(parity); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { b.classList.remove('held'); release(); });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      b.addEventListener('keydown', (e) => { if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) { e.preventDefault(); begin(parity); } });
      b.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); release(); } });
    }
    box.querySelector('.cancel').onclick = () => { if (!done) renderActions(); };
  }

  function save() {
    if (Net.role !== 'off') return;
    store.set('save', S && S.phase !== 'over' ? { state: S, at: Date.now() } : null);
  }

  /* ---------- คำสั่ง: ออฟไลน์/โฮสต์รันเอง ผู้เล่นออนไลน์ส่งไปให้โฮสต์ ---------- */
  const CMD = {
    roll: (s, n) => G.roll(s, n && !G.cur(s).jail ? G.pairFor(n) : undefined),
    buy: (s) => G.buy(s),
    skip: (s) => G.skip(s),
    build: (s, i) => G.build(s, i),
    sell: (s, i) => G.sell(s, i),
    jail: (s, how) => G.leaveJail(s, how),
    settle: (s) => G.settle(s),
    auto: (s) => G.autoSettle(s),
    card: (s, t) => G.resolveCard(s, t),
    end: (s) => G.endTurn(s),
  };
  let pending = false;
  function dispatch(cmd, arg) {
    if (!S || busy) return;
    if (Net.role === 'guest') {
      if (pending) return;
      pending = true;
      setTimeout(() => { pending = false; }, 4000);
      Net.send({ t: 'cmd', cmd, arg });
      return;
    }
    run(cmd, arg);
  }

  async function run(cmd, arg) {
    if (busy || !S || !CMD[cmd]) return;
    busy = true;
    const mine = session;
    const r = CMD[cmd](S, arg);
    const events = Array.isArray(r) ? r : [];
    if (cmd === 'buy' || cmd === 'build') sfx.good();
    else if (cmd === 'sell') sfx.step();
    save();
    if (Net.role === 'host') Net.broadcast({ t: 'state', state: S, events });
    renderActions();
    await animate(events);
    if (mine !== session) return;
    busy = false;
    shownPos = S.players.map((p) => p.pos);
    render();
    if (S.phase === 'over') showWinner();
    else { prompt(); refreshModal(); }
  }

  let chain = Promise.resolve();
  function onState(msg) {
    chain = chain.then(async () => {
      if (!S) return;
      pending = false;
      if (modalKind) closeModal();
      const mine = session;
      busy = true;
      S = msg.state;
      renderActions();
      await animate(msg.events || []);
      if (mine !== session) return;
      busy = false;
      shownPos = S.players.map((p) => p.pos);
      render();
      if (S.phase === 'over') showWinner();
      else { prompt(); refreshModal(); }
    });
  }

  async function animate(events) {
    const mine = session;
    for (const e of events) {
      if (e.type === 'dice') {
        sfx.dice();
        await (B ? B.rollDice(e.dice, 1000) : wait(600));
        if (mine !== session) return;
        await wait(250);
      } else if (e.type === 'move') {
        const dir = e.forward === false ? -1 : 1;
        if (e.jump) {
          shownPos[e.player] = e.to;
          sfx.bad();
          B?.movePawn(e.player, e.to, 550, 2.2);
          await wait(600);
        }
        while (shownPos[e.player] !== e.to) {
          if (mine !== session) return;
          shownPos[e.player] = (shownPos[e.player] + dir + TILES.length) % TILES.length;
          sfx.step();
          B?.movePawn(e.player, shownPos[e.player], 150);
          B?.setHere(shownPos[S.turn]);
          await wait(155);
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

  // เปิดหน้าต่างที่ต้องให้ผู้เล่นตัดสินใจต่อ
  function prompt() {
    if (S.phase === 'card') showCard();
    else if (S.phase === 'buy' && canControl() && !G.cur(S).bot) offer();
    else scheduleBot();
  }

  function offer() {
    const p = G.cur(S);
    const t = TILES[p.pos];
    modal(`${deed(p.pos)}<p>เงินสดของคุณ ${baht(p.cash)}</p>`, [
      [`ซื้อ ${baht(t.price)}`, () => dispatch('buy'), true],
      ['ไม่ซื้อ', () => dispatch('skip')],
    ], false, 'offer');
  }

  function showCard() {
    const c = G.cardData(S.card);
    const p = G.cur(S);
    const luck = S.card.kind === 'luck';
    const stake = c.raid ? `ปล้นสูงสุด ${baht(c.raid)}` : c.blackout || c.blackoutSelf ? '💡 ไฟดับ' : c.shield ? '🛡️ ได้บัตรป้องกัน' : c.upgrade ? '🏗️ อัพเกรดตึกฟรี 1 ระดับ' : c.robbed ? `เสีย ${baht(c.robbed)}` : c.gain ? `รับ ${baht(c.gain)}` : c.lose ? `จ่าย ${baht(c.lose)}` : c.each ? `รับคนละ ${baht(c.each)}`
      : c.give ? `ให้คนละ ${baht(c.give)}` : c.repair ? `ระดับละ ${baht(c.repair)}` : '';
    beep([500, 700, 900], 0.06);
    const html = `<div class="flip ${S.card.kind}"><div class="big">${luck ? '❓' : '💌'}</div><h2>${luck ? 'เสี่ยงโชค' : 'ดวงชะตา'}</h2>
      <p>${chip(p)} <b>${esc(p.name)}</b></p><p class="card-text">${esc(c.text)}</p><p><b>${stake}</b></p></div>`;
    const online = Net.role !== 'off';
    if (online && p.bot) {
      modal(html, [], true, 'card');
      if (Net.role === 'host') {
        const mine = session;
        setTimeout(() => { if (mine === session && S.phase === 'card') dispatch('card'); }, 2400);
      }
    } else if (!canControl()) {
      modal(`${html}<p>⏳ รอ ${esc(p.name)} กดตกลง…</p>`, [], true, 'card');
    } else if (c.raid || c.blackout) {
      const kind = c.raid ? 'raid' : 'blackout';
      const list = G.targetsFor(S, kind);
      const pick = list.length
        ? list.map((q) => [`${c.raid ? '🏴‍☠️ ปล้น' : '💡 ตัดไฟ'} ${q.name} (${c.raid ? baht(q.cash) : `โฉนด ${G.propsOf(S, q.id).length}`}${q.shield ? ' 🛡️' : ''})`, () => dispatch('card', q.id), true])
        : [['ตกลง (ไม่มีเป้าหมาย)', () => dispatch('card'), true]];
      modal(`${html}<p>เลือกเป้าหมาย</p>`, pick, true, 'card');
    } else {
      modal(html, [['ตกลง', () => dispatch('card'), true]], true, 'card');
    }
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
    if (!S || busy || dialog.open || S.phase === 'over' || Net.role === 'guest') return;
    if (!G.cur(S).bot) {
      // คนเล่น: ทำเสร็จแล้วจบตาให้เอง (ยกเว้นยังมีตึกให้เลือกสร้างที่ช่องนี้)
      const q = G.cur(S);
      if (S.phase === 'end' && !(S.canBuild === q.pos && G.canBuild(S, q.pos))) {
        botTimer = setTimeout(() => { if (S && !busy && !dialog.open && S.phase === 'end' && !G.cur(S).bot) run('end'); }, 800);
      }
      return;
    }
    botTimer = setTimeout(() => {
      const p = G.cur(S);
      // สร้างตึกเมื่อยังเหลือเงินสำรอง
      if (S.phase === 'roll' || S.phase === 'end') {
        const i = G.propsOf(S, p.id).find((j) => G.canBuild(S, j) && p.cash - G.buildCost(j) >= 2000);
        if (i !== undefined) { run('build', i); return; }
      }
      if (S.phase === 'roll') {
        if (p.jail && p.passes) run('jail', 'pass');
        else if (p.jail && p.cash > 4000) run('jail', 'pay');
        else run('roll');
      } else if (S.phase === 'buy') run(p.cash - TILES[p.pos].price >= 1000 ? 'buy' : 'skip');
      else if (S.phase === 'card') showCard();
      else if (S.phase === 'debt') run('auto');
      else if (S.phase === 'end') run('end');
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
    pending = false;
    clearTimeout(botTimer);
    closeModal();
    save();
    if (Net.role === 'host') Net.broadcast({ t: 'closed' });
    Net.close();
    B?.stop();
    S = null;
    lobby = null;
    seats = [];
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
    pending = false;
    closeModal();
    S = state;
    shownPos = S.players.map((p) => p.pos);
    applyNames();
    show('game');
    if (ensureBoard()) {
      B.refreshTextures();
      B.setDice(S.dice);
      B.start();
      const r = $('#stage').getBoundingClientRect();
      B.resize(r.width, r.height);
      B.resetView();
    }
    render();
    save();
    keepAwake();
    prompt();
  }

  /* ---------- ตั้งค่าผู้เล่น (เครื่องเดียว) ---------- */
  function readOpts(root) {
    const q = (n) => root.querySelector(`[name=${n}]`);
    const limit = q('limit').value;
    return {
      minutes: limit[0] === 'm' ? +limit.slice(1) : 0,
      rounds: limit[0] === 'r' ? +limit.slice(1) : 0,
      startCash: +q('cash').value,
      jackpot: q('jackpot').checked,
    };
  }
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
    store.set('roster', roster);
    Net.close();
    enterGame(G.newGame(roster.map((r, i) => ({ ...r, name: r.name || `ผู้เล่น ${i + 1}`, color: COLORS[i] })), readOpts(e.target)));
  };

  /* ---------- ออนไลน์ ---------- */
  const myName = () => ($('#on-name').value.trim() || 'ผู้เล่น').slice(0, 14);
  const optSummary = (o) => `${o.minutes ? o.minutes + ' นาที' : o.rounds ? o.rounds + ' รอบ' : 'เล่นจนเหลือคนเดียว'} · เงินเริ่มต้น ${baht(o.startCash)}`;
  const inviteLink = () => `${location.origin}${location.pathname}?room=${Net.code}`;

  function renderLobby() {
    const host = Net.role === 'host';
    $('#lobby-code').textContent = Net.code || '-----';
    $('#lobby-list').innerHTML = lobby.players.map((p, i) => `<li style="--c:${COLORS[i]}"><span class="grow">${esc(p.name)}${p.bot ? ' 🤖' : ''}
      ${i === 0 ? '<small>(โฮสต์)</small>' : ''}${i === lobby.you ? '<small> (คุณ)</small>' : ''}</span>
      ${host && i > 0 ? `<button type="button" class="btn small" data-kick="${i}" aria-label="เอาออก">✕</button>` : ''}</li>`).join('');
    $('#lobby-opts').hidden = !host;
    $('#btn-start').hidden = !host;
    $('#btn-start').disabled = lobby.players.length < 2;
    $('#btn-lobby-bot').disabled = lobby.players.length >= 6;
    $('#lobby-wait').hidden = host;
    $('#lobby-wait').textContent = `รอโฮสต์กดเริ่มเกม… (${optSummary(lobby.opt)})`;
  }
  function pushLobby() {
    renderLobby();
    const pub = lobby.players.map(({ name, bot }) => ({ name, bot }));
    seats = lobby.players.map((p) => p.conn || null);
    Net.conns = new Map(seats.map((c, i) => [i, c]).filter(([, c]) => c));
    lobby.players.forEach((p, i) => { if (p.conn) Net.sendTo(p.conn, { t: 'lobby', players: pub, you: i, opt: lobby.opt, code: Net.code }); });
  }
  const failOnline = (text) => { Net.close(); $('#online-error').textContent = text; show('online'); };

  function hostRoom() {
    if (!Net.available()) { $('#online-error').textContent = 'โหลดระบบออนไลน์ไม่สำเร็จ ลองรีเฟรชหน้า'; return; }
    store.set('myname', $('#on-name').value.trim());
    $('#online-error').textContent = 'กำลังสร้างห้อง…';
    Net.hostRoom({
      onOpen() {
        lobby = { players: [{ name: myName(), bot: false }], opt: readOpts($('#lobby-opts')), you: 0 };
        $('#lobby-error').textContent = '';
        show('lobby');
        pushLobby();
      },
      onError: failOnline,
      onJoin(conn, hello) {
        if (S || !lobby) { Net.sendTo(conn, { t: 'reject', reason: 'ห้องนี้เริ่มเล่นไปแล้ว' }); setTimeout(() => conn.close(), 300); return; }
        if (lobby.players.length >= 6) { Net.sendTo(conn, { t: 'reject', reason: 'ห้องเต็มแล้ว (สูงสุด 6 คน)' }); setTimeout(() => conn.close(), 300); return; }
        lobby.players.push({ name: String(hello.name || 'ผู้เล่น').slice(0, 14), bot: false, conn });
        pushLobby();
      },
      onMsg(conn, msg) {
        const idx = seats.indexOf(conn);
        if (idx > 0 && msg.t === 'cmd') hostCmd(idx, msg);
      },
      onLeave(conn) {
        const idx = seats.indexOf(conn);
        if (idx < 1) return;
        if (S) {
          const p = S.players[idx];
          if (p.bot) return;
          p.bot = true;
          p.name += ' (ออก)';
          S.log.unshift(`${p.name} หลุดจากห้อง บอทเล่นแทน`);
          seats[idx] = null;
          Net.conns.delete(idx);
          Net.broadcast({ t: 'state', state: S, events: [] });
          if (!busy) { render(); prompt(); }
        } else if (lobby) {
          lobby.players.splice(idx, 1);
          pushLobby();
        }
      },
    });
  }

  function hostCmd(idx, msg) {
    if (!S || S.phase === 'over' || idx !== S.turn || !(msg.cmd in CMD)) return;
    const a = msg.arg;
    if (msg.cmd === 'roll' && a !== undefined && !(Number.isInteger(a) && a >= 2 && a <= 12)) return;
    if ((msg.cmd === 'build' || msg.cmd === 'sell') && !(Number.isInteger(a) && a >= 0 && a < TILES.length)) return;
    if (msg.cmd === 'card' && a !== undefined && !(Number.isInteger(a) && a >= 0 && a < S.players.length)) return;
    if (msg.cmd === 'jail' && a !== 'pay' && a !== 'pass') return;
    const tryRun = (n = 0) => {
      if (!busy) run(msg.cmd, a);
      else if (n < 25) setTimeout(() => tryRun(n + 1), 200);
    };
    tryRun();
  }

  function joinRoom(code) {
    if (!Net.available()) { $('#online-error').textContent = 'โหลดระบบออนไลน์ไม่สำเร็จ ลองรีเฟรชหน้า'; return; }
    code = Net.clean(code);
    if (code.length !== 5) { $('#online-error').textContent = 'รหัสห้องมี 5 ตัวอักษร'; return; }
    store.set('myname', $('#on-name').value.trim());
    $('#online-error').textContent = 'กำลังเข้าห้อง…';
    Net.joinRoom(code, myName(), {
      onOpen() { Net.code = code; },
      onError: failOnline,
      onClose() {
        if (!S && !lobby) return;
        closeModal();
        const wasPlaying = !!S;
        goHome();
        modal(`<h2>หลุดจากห้อง</h2><p>${wasPlaying ? 'การเชื่อมต่อกับโฮสต์ขาดหาย' : 'โฮสต์ปิดห้อง'}</p>`);
      },
      onMsg(msg) {
        if (msg.t === 'lobby') {
          Net.me = msg.you;
          Net.code = msg.code || code;
          lobby = { players: msg.players, opt: msg.opt, you: msg.you };
          if (!S) { show('lobby'); $('#lobby-error').textContent = ''; renderLobby(); }
        } else if (msg.t === 'reject') {
          failOnline(msg.reason);
        } else if (msg.t === 'start') {
          Net.me = msg.you;
          enterGame(msg.state);
        } else if (msg.t === 'state') {
          onState(msg);
        } else if (msg.t === 'closed') {
          const wasPlaying = !!S;
          goHome();
          modal(`<h2>โฮสต์ปิดห้องแล้ว</h2><p>${wasPlaying ? 'เกมนี้จบลงแล้ว' : 'กลับไปสร้างหรือเข้าห้องใหม่ได้'}</p>`);
        }
      },
    });
  }

  $('#btn-online').onclick = () => {
    $('#on-name').value ||= store.get('myname', '');
    $('#online-error').textContent = '';
    show('online');
  };
  $('#btn-create').onclick = hostRoom;
  $('#online-form').onsubmit = (e) => { e.preventDefault(); joinRoom($('#on-code').value); };
  $('#on-code').addEventListener('input', (e) => { e.target.value = Net.clean(e.target.value); });
  $('#lobby-opts').addEventListener('change', () => { if (lobby && Net.role === 'host') { lobby.opt = readOpts($('#lobby-opts')); pushLobby(); } });
  $('#btn-lobby-bot').onclick = () => {
    if (!lobby || lobby.players.length >= 6) return;
    const n = lobby.players.filter((p) => p.bot).length + 1;
    lobby.players.push({ name: `บอท ${n}`, bot: true });
    pushLobby();
  };
  $('#lobby-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kick]');
    if (!b || Net.role !== 'host') return;
    const [gone] = lobby.players.splice(+b.dataset.kick, 1);
    if (gone.conn) { Net.sendTo(gone.conn, { t: 'reject', reason: 'โฮสต์เอาคุณออกจากห้อง' }); setTimeout(() => gone.conn.close(), 300); }
    pushLobby();
  });
  $('#btn-copy').onclick = async () => {
    const url = inviteLink();
    try {
      if (navigator.share) await navigator.share({ title: 'เกมเศรษฐี', text: `มาเล่นเกมเศรษฐีด้วยกัน รหัสห้อง ${Net.code}`, url });
      else { await navigator.clipboard.writeText(url); $('#btn-copy').textContent = '✅ คัดลอกแล้ว'; setTimeout(() => { $('#btn-copy').textContent = '📋 คัดลอกลิงก์เชิญ'; }, 1800); }
    } catch { $('#lobby-error').textContent = `ลิงก์เชิญ: ${url}`; }
  };
  $('#btn-leave').onclick = goHome;
  $('#btn-start').onclick = () => {
    if (Net.role !== 'host' || lobby.players.length < 2) return;
    const opt = readOpts($('#lobby-opts'));
    const state = G.newGame(lobby.players.map((p, i) => ({ name: p.name, bot: p.bot, color: COLORS[i] })), opt);
    seats = lobby.players.map((p) => p.conn || null);
    Net.conns = new Map(seats.map((c, i) => [i, c]).filter(([, c]) => c));
    seats.forEach((c, i) => { if (c) Net.sendTo(c, { t: 'start', state, you: i }); });
    Net.me = 0;
    enterGame(state);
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
    <li>ก่อนทอย เลือก "คู่" หรือ "คี่" ได้ จะมีแถบวิ่ง กด "หยุด" ให้ตรงเลขที่อยากได้</li>
    <li>การ์ด: ปล้นเมือง (ขโมยเงินคนรวยสุด) ตัดไฟ (คนที่ดินเยอะสุดเก็บค่าเช่าไม่ได้) บัตรป้องกัน 🛡️ กันได้ทั้งสองอย่าง</li>
    <li>เงินไม่พอจ่าย ต้องขายตึกหรือที่ดินครึ่งราคา ขายหมดยังไม่พอคือล้มละลาย</li>
    <li>เมื่อจบเกม คนที่เงินสด + ทรัพย์สินมากที่สุดชนะ</li>
    <li>เล่นออนไลน์: ลาก/หมุนกระดานเพื่อเปลี่ยนมุมมอง แตะช่องเพื่อดูโฉนด</li>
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
    Net.close();
    enterGame(saved.state);
  };
  document.querySelectorAll('[data-home]').forEach((b) => { b.onclick = goHome; });
  $('#btn-menu').onclick = () => {
    const online = Net.role !== 'off';
    const items = [['เล่นต่อ', null, true], ['วิธีเล่น', () => modal(RULES)]];
    items.push([online ? (Net.role === 'host' ? 'ปิดห้อง / ออก' : 'ออกจากห้อง') : 'กลับหน้าแรก', goHome]);
    if (Net.role !== 'guest') {
      items.push(['จบเกมตอนนี้', () => modal('<p class="card-text">จบเกมและนับทรัพย์สินเลย?</p>', [['นับเงิน', () => {
        session++; busy = false; clearTimeout(botTimer);
        shownPos = S.players.map((p) => p.pos);
        G.finish(S, 'ตกลงจบเกม');
        save();
        if (Net.role === 'host') Net.broadcast({ t: 'state', state: S, events: [] });
        render();
        showWinner();
      }, true], ['ยกเลิก']])]);
    }
    modal(`<h2>พักเกม</h2><p>${online ? (Net.role === 'host' ? 'ถ้าโฮสต์ออก ห้องจะปิด' : 'ถ้าออก บอทจะเล่นแทนคุณ') : 'เกมถูกบันทึกอัตโนมัติ'}</p>`, items);
  };
  const soundIcon = () => { $('#btn-sound').textContent = muted ? '🔇' : '🔊'; };
  $('#btn-sound').onclick = () => { muted = !muted; store.set('muted', muted); soundIcon(); };
  soundIcon();
  $('#btn-view').onclick = () => B?.resetView();
  $('#btn-full').hidden = !document.documentElement.requestFullscreen;
  $('#btn-full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
  $('#players').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) lands(+b.dataset.p);
  });
  $('#btn-lands').onclick = () => lands(Net.role === 'off' ? S.turn : Net.me);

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
  $('#btn-continue').hidden = !store.get('save', null);

  // เข้าห้องจากลิงก์เชิญ ?room=XXXXX
  const invited = Net.clean(new URLSearchParams(location.search).get('room'));
  if (invited) {
    $('#on-name').value = store.get('myname', '');
    $('#on-code').value = invited;
    show('online');
  }
  window.__rich = { state: () => S, board: () => B, net: Net, refresh: () => { shownPos = S.players.map((p) => p.pos); render(); } };
})();
