/* ฉาก 3D: กระดาน ตึก ตัวหมาก ลูกเต๋า (Three.js) ไม่ยุ่งกับกติกา รับแค่คำสั่งแสดงผล */
import * as THREE from '../vendor/three.module.min.js';

const H = 10.5; // ครึ่งหนึ่งของด้านกระดาน
const C = 2.4; // ขนาดช่องมุม
const W = 1.8; // ความกว้างช่องปกติ
const TOP = 0.25; // ความสูงช่อง
const PX = 150; // พิกเซลต่อหน่วยของพื้นผิวช่อง
const PAPER = '#fdf6e3';
const INK = '#3b2417';

export function tileLayout(i) {
  const e = H - C / 2;
  if (i % 10 === 0) return { x: i === 0 || i === 30 ? e : -e, z: i < 20 ? e : -e, w: C, d: C, side: 'c' };
  if (i < 10) return { x: H - C - (i - 0.5) * W, z: e, w: W, d: C, side: 'b' };
  if (i < 20) return { x: -e, z: H - C - (i - 10 - 0.5) * W, w: C, d: W, side: 'l' };
  if (i < 30) return { x: -H + C + (i - 20 - 0.5) * W, z: -e, w: W, d: C, side: 't' };
  return { x: e, z: -H + C + (i - 30 - 0.5) * W, w: C, d: W, side: 'r' };
}

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const srgb = (t) => { t.colorSpace = THREE.SRGBColorSpace; return t; };
const font = (px) => `600 ${px}px Mitr, "Noto Sans Thai", sans-serif`;

function fitLines(ctx, text, maxW, size) {
  for (let s = size; s >= size * 0.62; s -= 2) {
    ctx.font = font(s);
    if (ctx.measureText(text).width <= maxW) return { lines: [text], size: s };
  }
  const mid = Math.ceil(text.length / 2);
  const lines = [text.slice(0, mid), text.slice(mid)];
  for (let s = size * 0.9; s > 10; s -= 2) {
    ctx.font = font(s);
    if (lines.every((l) => ctx.measureText(l).width <= maxW)) return { lines, size: s };
  }
  return { lines, size: 10 };
}

function drawTile(ctx, t, i, lay, groups, ownerColor) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const corner = lay.side === 'c';
  const bg = corner ? '#f5e3a8' : t.type === 'luck' ? '#ffe1c2' : t.type === 'fate' ? '#dbeccb' : PAPER;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  let box = { x: 0, y: 0, w, h };
  if (t.group) {
    const band = Math.round((lay.side === 'b' || lay.side === 't' ? h : w) * 0.22);
    ctx.fillStyle = groups[t.group].color;
    if (lay.side === 'b') { ctx.fillRect(0, 0, w, band); box = { x: 0, y: band, w, h: h - band }; }
    else if (lay.side === 't') { ctx.fillRect(0, h - band, w, band); box = { x: 0, y: 0, w, h: h - band }; }
    else if (lay.side === 'l') { ctx.fillRect(w - band, 0, band, h); box = { x: 0, y: 0, w: w - band, h }; }
    else { ctx.fillRect(0, 0, band, h); box = { x: band, y: 0, w: w - band, h }; }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  const cx = box.x + box.w / 2;
  const unit = Math.min(box.w, box.h);
  const price = t.price || t.amount;
  const priceText = price ? '฿' + price.toLocaleString('en-US') : '';
  if (t.group) {
    const f = fitLines(ctx, t.name, box.w * 0.88, unit * 0.27);
    const lh = f.size * 1.1;
    const y0 = box.y + box.h * 0.4 - ((f.lines.length - 1) * lh) / 2;
    ctx.font = font(f.size);
    f.lines.forEach((l, k) => ctx.fillText(l, cx, y0 + k * lh));
    ctx.font = font(unit * 0.22);
    ctx.globalAlpha = 0.7;
    ctx.fillText(priceText, cx, box.y + box.h * 0.82);
    ctx.globalAlpha = 1;
  } else {
    ctx.font = `${unit * (corner ? 0.42 : 0.36)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.fillText(t.icon || '', cx, box.y + box.h * 0.34);
    const f = fitLines(ctx, t.name, box.w * 0.9, unit * (corner ? 0.18 : 0.17));
    const lh = f.size * 1.1;
    const y0 = box.y + box.h * 0.68 - ((f.lines.length - 1) * lh) / 2;
    ctx.font = font(f.size);
    f.lines.forEach((l, k) => ctx.fillText(l, cx, y0 + k * lh));
    if (priceText) {
      ctx.font = font(unit * 0.17);
      ctx.globalAlpha = 0.7;
      ctx.fillText(priceText, cx, box.y + box.h * 0.92);
      ctx.globalAlpha = 1;
    }
  }
  if (ownerColor) {
    ctx.strokeStyle = ownerColor;
    ctx.lineWidth = unit * 0.1;
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
  }
}

const winCache = new Map();
function windowTexture(cols, rows, dark) {
  const key = cols + 'x' + rows + (dark ? 'd' : '');
  if (winCache.has(key)) return winCache.get(key);
  const cell = 32;
  const c = canvasOf(cols * cell, rows * cell);
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, c.width, c.height);
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      x.fillStyle = !dark && (r * 7 + k * 3) % 5 < 2 ? '#fff0a8' : dark ? '#2a2422' : '#4a3a38';
      x.fillRect(k * cell + 8, r * cell + 7, cell - 16, cell - 14);
    }
  }
  const tex = srgb(new THREE.CanvasTexture(c));
  tex.anisotropy = 4;
  winCache.set(key, tex);
  return tex;
}

function pipTexture(n) {
  const c = canvasOf(128, 128);
  const x = c.getContext('2d');
  x.fillStyle = '#fffdf4';
  x.fillRect(0, 0, 128, 128);
  const spots = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[n];
  x.fillStyle = n === 1 ? '#d62b2b' : '#2a1a10';
  for (const s of spots) {
    x.beginPath();
    x.arc(32 + (s % 3) * 32, 32 + Math.floor(s / 3) * 32, n === 1 ? 15 : 10, 0, Math.PI * 2);
    x.fill();
  }
  return srgb(new THREE.CanvasTexture(c));
}

function woodTexture() {
  const c = canvasOf(512, 512);
  const x = c.getContext('2d');
  x.fillStyle = '#6a4228';
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    x.fillStyle = `rgba(${i % 2 ? '30,15,5' : '150,100,60'},${0.05 + Math.random() * 0.1})`;
    x.fillRect(Math.random() * 512, 0, 1 + Math.random() * 5, 512);
  }
  const t = srgb(new THREE.CanvasTexture(c));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  return t;
}

const easeOutBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

/* ---------- ตึก 4 ระดับ ---------- */
function makeBuilding(level, color, dark) {
  const g = new THREE.Group();
  const mat = (c, extra) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, ...extra });
  const add = (geo, m, x, y, z, cast = true) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const walls = (cols, rows) => {
    const win = mat(color, { map: windowTexture(cols, rows, dark) });
    const plain = mat(color);
    return [win, win, plain, plain, win, win];
  };
  if (level === 0) {
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 8), mat('#eeeeee'), 0, 0.55, 0);
    add(new THREE.BoxGeometry(0.5, 0.3, 0.02), mat(color, { side: THREE.DoubleSide }), 0.27, 0.95, 0);
    add(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 12), mat('#b08850'), 0, 0.04, 0);
  } else if (level === 1) {
    add(new THREE.BoxGeometry(1, 0.62, 0.8), mat(color), 0, 0.31, 0);
    const roof = add(new THREE.ConeGeometry(0.88, 0.55, 4), mat('#b5432f'), 0, 0.89, 0);
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.85;
    add(new THREE.BoxGeometry(0.2, 0.34, 0.04), mat('#fff0a8'), 0, 0.17, 0.41, false);
  } else if (level === 2) {
    add(new THREE.BoxGeometry(1.3, 1, 0.85), walls(4, 3), 0, 0.5, 0);
    add(new THREE.BoxGeometry(1.4, 0.1, 0.95), mat('#b5432f'), 0, 1.05, 0);
  } else if (level === 3) {
    add(new THREE.BoxGeometry(0.85, 2, 0.85), walls(3, 7), -0.2, 1, 0);
    add(new THREE.BoxGeometry(0.5, 1.1, 0.7), walls(2, 4), 0.5, 0.55, 0.05);
    add(new THREE.BoxGeometry(0.9, 0.08, 0.9), mat('#555'), -0.2, 2.04, 0);
  } else {
    add(new THREE.BoxGeometry(1.6, 0.9, 1), walls(6, 3), 0, 0.45, 0);
    add(new THREE.BoxGeometry(0.95, 2.4, 0.95), walls(3, 8), 0, 1.2, 0);
    const roof = add(new THREE.ConeGeometry(0.85, 0.7, 4), mat('#f7c948', { metalness: 0.4, roughness: 0.35 }), 0, 2.75, 0);
    roof.rotation.y = Math.PI / 4;
    add(new THREE.BoxGeometry(0.7, 0.2, 0.06), mat('#f7c948', { emissive: '#f7a800', emissiveIntensity: 0.7 }), 0, 0.95, 0.53, false);
  }
  return g;
}

function makePawn(color) {
  const pts = [[0, 0], [0.34, 0], [0.36, 0.07], [0.27, 0.16], [0.17, 0.4], [0.13, 0.62], [0.2, 0.68], [0.12, 0.74], [0, 0.74]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.1 });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), m);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), m);
  head.position.y = 0.92;
  [body, head].forEach((x) => { x.castShadow = true; g.add(x); });
  return g;
}

function diceMaterials() {
  // +x=3 -x=4 +y=1 -y=6 +z=2 -z=5 (ผลรวมด้านตรงข้าม = 7)
  return [3, 4, 1, 6, 2, 5].map((n) => new THREE.MeshStandardMaterial({ map: pipTexture(n), roughness: 0.4 }));
}
const UP = {
  1: new THREE.Quaternion(),
  6: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI),
  3: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
  4: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2),
  2: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2),
  5: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
};
const Y = new THREE.Vector3(0, 1, 0);

export function createBoard(canvas, tiles, groups) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const coarse = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2a1a10');
  scene.fog = new THREE.Fog('#2a1a10', 40, 90);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 200);

  scene.add(new THREE.HemisphereLight('#fff4e0', '#8a6a4a', 1.05));
  const sun = new THREE.DirectionalLight('#fff0d8', 2.2);
  sun.position.set(-9, 20, 12);
  sun.castShadow = true;
  const sm = coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 5, far: 50 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  // โต๊ะไม้ และฐานกระดาน
  const table = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.85 }));
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.62;
  table.receiveShadow = true;
  scene.add(table);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(H * 2 + 1, 0.6, H * 2 + 1), new THREE.MeshStandardMaterial({ color: '#c9962f', roughness: 0.45, metalness: 0.3 }));
  rim.position.y = -0.32;
  rim.castShadow = rim.receiveShadow = true;
  scene.add(rim);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(H * 2, 0.3, H * 2), new THREE.MeshStandardMaterial({ color: '#3b2417', roughness: 0.7 }));
  slab.position.y = -0.02;
  slab.receiveShadow = true;
  scene.add(slab);

  // กลางกระดาน
  const feltCanvas = canvasOf(1024, 1024);
  const felt = new THREE.Mesh(new THREE.BoxGeometry(H * 2 - C * 2, 0.2, H * 2 - C * 2), [
    ...Array(2).fill(0).map(() => new THREE.MeshStandardMaterial({ color: '#17452f' })),
    new THREE.MeshStandardMaterial({ map: srgb(new THREE.CanvasTexture(feltCanvas)), roughness: 0.95 }),
    ...Array(3).fill(0).map(() => new THREE.MeshStandardMaterial({ color: '#17452f' })),
  ]);
  felt.position.y = 0.12;
  felt.receiveShadow = true;
  scene.add(felt);
  const drawFelt = () => {
    const x = feltCanvas.getContext('2d');
    const g = x.createRadialGradient(512, 512, 40, 512, 512, 720);
    g.addColorStop(0, '#2f8a5f');
    g.addColorStop(1, '#17452f');
    x.fillStyle = g;
    x.fillRect(0, 0, 1024, 1024);
    x.save();
    x.translate(512, 512);
    x.rotate(-Math.PI / 4);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#f7c948';
    x.strokeStyle = '#3b2417';
    x.lineWidth = 10;
    x.font = font(140);
    x.globalAlpha = 0.6;
    x.strokeText('เกมส์เศรษฐี', 0, 40);
    x.fillText('เกมส์เศรษฐี', 0, 40);
    x.restore();
    felt.material[2].map.needsUpdate = true;
  };
  const deckMat = (c, label) => {
    const cv = canvasOf(256, 160);
    const x = cv.getContext('2d');
    x.fillStyle = c;
    x.fillRect(0, 0, 256, 160);
    x.strokeStyle = '#fff';
    x.lineWidth = 8;
    x.strokeRect(10, 10, 236, 140);
    x.fillStyle = '#fff';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = font(46);
    x.fillText(label, 128, 80);
    return new THREE.MeshStandardMaterial({ map: srgb(new THREE.CanvasTexture(cv)), roughness: 0.6 });
  };
  const decks = [];
  const makeDecks = () => {
    decks.forEach((d) => scene.remove(d));
    decks.length = 0;
    [['#f59331', 'เสี่ยงโชค', -3.2, 0.5], ['#2f7fe0', 'ดวงชะตา', 3.2, -0.5]].forEach(([c, label, x, rot]) => {
      const m = deckMat(c, label);
      const side = new THREE.MeshStandardMaterial({ color: '#fffdf4' });
      const d = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 1.65), [side, side, m, side, side, side]);
      d.position.set(x, 0.45, -3.4);
      d.rotation.y = rot * 0.5 + (x < 0 ? 0.25 : -0.25);
      d.castShadow = d.receiveShadow = true;
      scene.add(d);
      decks.push(d);
    });
  };

  /* ---------- ช่อง ---------- */
  const tileGroup = new THREE.Group();
  scene.add(tileGroup);
  const tileState = tiles.map(() => ({ key: null, building: null, level: -1, owner: null }));
  const tileMesh = [];
  const pickables = [];
  const ownerColors = {};
  tiles.forEach((t, i) => {
    const lay = tileLayout(i);
    const cv = canvasOf(Math.round(lay.w * PX), Math.round(lay.d * PX));
    const tex = srgb(new THREE.CanvasTexture(cv));
    tex.anisotropy = 4;
    const base = new THREE.Mesh(new THREE.BoxGeometry(lay.w - 0.06, TOP, lay.d - 0.06), new THREE.MeshStandardMaterial({ color: '#d8c8a4', roughness: 0.7 }));
    base.position.set(lay.x, TOP / 2 - 0.02, lay.z);
    base.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(lay.w - 0.06, lay.d - 0.06), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(lay.x, TOP - 0.018, lay.z);
    top.receiveShadow = true;
    top.userData.tile = i;
    base.userData.tile = i;
    tileGroup.add(base, top);
    pickables.push(top, base);
    tileMesh.push({ lay, cv, tex, top });
  });
  const redrawTile = (i) => {
    const { lay, cv, tex } = tileMesh[i];
    drawTile(cv.getContext('2d'), tiles[i], i, lay, groups, tileState[i].owner);
    tex.needsUpdate = true;
  };
  function refreshTextures() {
    tiles.forEach((_, i) => redrawTile(i));
    drawFelt();
    makeDecks();
  }

  // วงแหวนบอกตำแหน่งตาปัจจุบัน
  const hereMat = new THREE.MeshBasicMaterial({ color: '#ffd84a', transparent: true, opacity: 0.35, depthWrite: false });
  const here = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hereMat);
  here.rotation.x = -Math.PI / 2;
  here.visible = false;
  scene.add(here);

  /* ---------- ตึก ---------- */
  const pops = [];
  function setOwners(owned, players) {
    tiles.forEach((t, i) => {
      if (!t.price) return;
      const own = owned[i];
      const dark = !!(own && players[own.owner].dark > 0);
      const key = own ? `${own.owner}-${own.level}-${players[own.owner].color}-${dark}` : '';
      const st = tileState[i];
      if (st.key === key) return;
      const ownerChanged = (own ? players[own.owner].color : null) !== st.owner;
      st.key = key;
      st.owner = own ? players[own.owner].color : null;
      if (ownerChanged) redrawTile(i);
      if (st.building) { tileGroup.remove(st.building); st.building = null; }
      if (!own || t.type !== 'prop') return;
      const b = makeBuilding(own.level, st.owner, dark);
      const lay = tileMesh[i].lay;
      b.position.set(lay.x, TOP - 0.02, lay.z);
      tileGroup.add(b);
      b.userData.tile = i;
      b.traverse((m) => { m.userData.tile = i; if (m.isMesh) pickables.push(m); });
      st.building = b;
      if (!reduced) { b.scale.setScalar(0.01); pops.push({ obj: b, t: 0 }); }
    });
  }

  /* ---------- ตัวหมาก ---------- */
  const pawns = [];
  const tilePoint = (i) => { const l = tileLayout(i); return new THREE.Vector3(l.x, TOP - 0.02, l.z); };
  function layoutPawns() {
    const by = new Map();
    pawns.forEach((p) => { if (p.visible) (by.get(p.tile) || by.set(p.tile, []).get(p.tile)).push(p); });
    by.forEach((list, tile) => {
      const c = tilePoint(tile);
      list.forEach((p, k) => {
        const n = list.length;
        const r = n > 1 ? 0.5 : 0;
        const a = (k / n) * Math.PI * 2 + 0.6;
        p.dest = new THREE.Vector3(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r);
      });
    });
  }
  function setPawns(players, positions) {
    while (pawns.length > players.length) { const p = pawns.pop(); scene.remove(p.mesh); }
    players.forEach((pl, id) => {
      let p = pawns[id];
      if (!p || p.color !== pl.color) {
        if (p) scene.remove(p.mesh);
        p = { mesh: makePawn(pl.color), color: pl.color, tile: positions[id], visible: true, move: null, dest: null };
        pawns[id] = p;
        scene.add(p.mesh);
        p.mesh.position.copy(tilePoint(positions[id]));
        p.placed = false;
      }
      p.visible = !pl.out;
      p.mesh.visible = p.visible;
      p.tile = positions[id];
    });
    layoutPawns();
    pawns.forEach((p) => { if (!p.placed || !p.move) { p.mesh.position.copy(p.dest); p.placed = true; } });
  }
  function movePawn(id, tile, ms = 150, hop = 0.55) {
    const p = pawns[id];
    if (!p) return;
    p.tile = tile;
    const from = p.mesh.position.clone();
    layoutPawns();
    p.move = reduced ? null : { from, t: 0, ms, hop };
    if (!p.move) p.mesh.position.copy(p.dest);
  }
  let active = -1;
  const setActive = (id) => { active = id; };
  function setHere(tile) {
    const lay = tileLayout(tile);
    here.scale.set(lay.w - 0.06, lay.d - 0.06, 1);
    here.position.set(lay.x, TOP + 0.01, lay.z);
    here.visible = true;
  }

  /* ---------- ลูกเต๋า ---------- */
  const dice = [-1.1, 1.1].map((x) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), diceMaterials());
    m.castShadow = true;
    m.position.set(x, 0.6, 0.5);
    scene.add(m);
    return { mesh: m, rest: new THREE.Vector3(x, 0.6, 0.5), anim: null, q: new THREE.Quaternion() };
  });
  function faceQuat(v, yaw) {
    return new THREE.Quaternion().setFromAxisAngle(Y, yaw).multiply(UP[v]);
  }
  function setDice(vals) {
    dice.forEach((d, k) => { d.q = faceQuat(vals[k], k * 0.7 + 0.3); d.mesh.quaternion.copy(d.q); d.mesh.position.copy(d.rest); });
  }
  function rollDice(vals, ms = 1000) {
    if (reduced) { setDice(vals); return Promise.resolve(); }
    return new Promise((resolve) => {
      dice.forEach((d, k) => {
        const final = faceQuat(vals[k], Math.random() * Math.PI * 2);
        d.anim = {
          t: 0, ms, final,
          axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
          turns: 3 + Math.random() * 2,
          from: new THREE.Vector3(d.rest.x * 2.2 + (Math.random() - 0.5) * 2, 6 + Math.random() * 2, 5),
          to: new THREE.Vector3(d.rest.x + (Math.random() - 0.5) * 0.7, d.rest.y, d.rest.z + (Math.random() - 0.5) * 1.4),
          done: k === 1 ? resolve : null,
        };
      });
    });
  }

  /* ---------- กล้อง ---------- */
  const view = { yaw: 0, pitch: 0.95, dist: 30 };
  const DEF = { yaw: 0, pitch: 0.95 };
  const target = new THREE.Vector3(0, 0.3, 0.6);
  let size = { w: 1, h: 1 };
  function fit() {
    const a = size.w / size.h;
    const tv = Math.tan((camera.fov * Math.PI) / 360);
    const dh = (H + 1.8) / (tv * a);
    const dv = (H * Math.sin(view.pitch) + 3.2) / tv;
    view.dist = Math.max(dh * 1.1, dv * 1.05);
  }
  function placeCamera() {
    const cp = Math.cos(view.pitch);
    camera.position.set(
      target.x + view.dist * Math.sin(view.yaw) * cp,
      target.y + view.dist * Math.sin(view.pitch),
      target.z + view.dist * Math.cos(view.yaw) * cp,
    );
    camera.lookAt(target);
  }
  function resize(w, h) {
    size = { w: Math.max(w, 1), h: Math.max(h, 1) };
    renderer.setSize(size.w, size.h, false);
    camera.aspect = size.w / size.h;
    camera.updateProjectionMatrix();
    fit();
    placeCamera();
  }
  function resetView() { view.yaw = DEF.yaw; view.pitch = DEF.pitch; fit(); placeCamera(); }

  /* ---------- ควบคุม ---------- */
  const ray = new THREE.Raycaster();
  const api = { onPick: null };
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) < 8) return;
    down.moved = true;
    view.yaw = Math.max(-0.7, Math.min(0.7, view.yaw - dx * 0.005));
    view.pitch = Math.max(0.55, Math.min(1.3, view.pitch + dy * 0.004));
    down.x = e.clientX;
    down.y = e.clientY;
    fit();
    placeCamera();
  });
  const end = (e) => {
    if (!down) return;
    const wasClick = !down.moved && e.type === 'pointerup';
    down = null;
    if (!wasClick) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    if (hit && api.onPick) api.onPick(hit.object.userData.tile);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.pitch = Math.max(0.55, Math.min(1.3, view.pitch + e.deltaY * 0.001)); fit(); placeCamera(); }, { passive: false });

  /* ---------- ลูป ---------- */
  const clock = new THREE.Clock();
  let running = false;
  let frames = 0;
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    const now = clock.elapsedTime;
    frames++;
    for (const p of pawns) {
      if (!p.dest) continue;
      if (p.move) {
        p.move.t += (dt * 1000) / p.move.ms;
        const t = Math.min(p.move.t, 1);
        p.mesh.position.lerpVectors(p.move.from, p.dest, t);
        p.mesh.position.y += Math.sin(t * Math.PI) * p.move.hop;
        if (t >= 1) { p.move = null; p.mesh.position.copy(p.dest); }
      }
    }
    pawns.forEach((p, id) => {
      const on = id === active && !p.move && p.visible;
      p.mesh.scale.setScalar(on ? 1.2 : 1);
      if (on) p.mesh.position.y = p.dest.y + 0.08 + Math.abs(Math.sin(now * 3)) * 0.18;
      else if (!p.move && p.dest) p.mesh.position.y = p.dest.y;
    });
    for (let k = pops.length - 1; k >= 0; k--) {
      const q = pops[k];
      q.t += dt / 0.45;
      q.obj.scale.setScalar(Math.max(0.01, easeOutBack(Math.min(q.t, 1))));
      if (q.t >= 1) pops.splice(k, 1);
    }
    for (const d of dice) {
      const a = d.anim;
      if (!a) continue;
      a.t += (dt * 1000) / a.ms;
      const t = Math.min(a.t, 1);
      const e = easeOut(t);
      d.mesh.position.lerpVectors(a.from, a.to, e);
      d.mesh.position.y = a.to.y + (a.from.y - a.to.y) * Math.pow(1 - t, 2) * (t < 0.5 ? 1 : 0.35) + Math.abs(Math.cos(t * Math.PI * 3.5)) * 0.9 * Math.pow(1 - t, 2);
      const spin = new THREE.Quaternion().setFromAxisAngle(a.axis, (1 - e) * a.turns * Math.PI * 2);
      d.mesh.quaternion.copy(a.final).premultiply(spin);
      if (t >= 1) { d.mesh.position.copy(a.to); d.mesh.quaternion.copy(a.final); d.anim = null; a.done?.(); }
    }
    hereMat.opacity = 0.28 + Math.sin(now * 4) * 0.12;
    renderer.render(scene, camera);
  }
  const start = () => { if (!running) { running = true; clock.getDelta(); requestAnimationFrame(frame); } };
  const stop = () => { running = false; };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (api.wanted) start(); });

  Object.assign(api, {
    resize, setOwners, setPawns, movePawn, setActive, setHere, setDice, rollDice, resetView, refreshTextures,
    start() { api.wanted = true; start(); },
    stop() { api.wanted = false; stop(); },
    get frames() { return frames; },
  });
  refreshTextures();
  document.fonts?.load(font(30)).then(() => document.fonts.ready).then(refreshTextures).catch(() => {});
  setDice([1, 1]);
  return api;
}
