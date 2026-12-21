/* ฉาก 3D: กระดาน ตึก ตัวหมาก ลูกเต๋า (Three.js) ไม่ยุ่งกับกติกา รับแค่คำสั่งแสดงผล */
import * as THREE from '../vendor/three.module.min.js';

const H = 10.5; // ครึ่งหนึ่งของด้านกระดาน
const C = 2.4; // ขนาดช่องมุม
const W = 1.8; // ความกว้างช่องปกติ
const TOP = 0.25; // ความสูงช่อง
const PX = 150; // พิกเซลต่อหน่วยของพื้นผิวช่อง
const PAPER = '#f6e9c6';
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
  const bg = corner ? '#fbd96a' : t.type === 'luck' ? '#ffe1c2' : t.type === 'fate' ? '#dbeccb' : PAPER;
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
    ctx.globalAlpha = 1;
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
      ctx.globalAlpha = 1;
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
  x.fillStyle = '#a45a2c';
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 180; i++) {
    x.fillStyle = `rgba(${i % 2 ? '60,25,8' : '175,115,70'},${0.04 + Math.random() * 0.09})`;
    x.fillRect(0, Math.random() * 512, 512, 1 + Math.random() * 4);
  }
  x.fillStyle = 'rgba(50,20,5,0.55)';
  for (let k = 0; k < 4; k++) x.fillRect(0, k * 128, 512, 2);
  const t = srgb(new THREE.CanvasTexture(c));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 5);
  t.anisotropy = 4;
  return t;
}

function rrPath(P, w, d, r) {
  const x = -w / 2, y = -d / 2;
  P.moveTo(x + r, y);
  P.lineTo(x + w - r, y); P.quadraticCurveTo(x + w, y, x + w, y + r);
  P.lineTo(x + w, y + d - r); P.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  P.lineTo(x + r, y + d); P.quadraticCurveTo(x, y + d, x, y + d - r);
  P.lineTo(x, y + r); P.quadraticCurveTo(x, y, x + r, y);
  return P;
}
// กล่องขอบมนแบบมีมุมเอียง (ตั้งฐานที่ y=0 สูง h)
function roundedSlab(w, d, h, r, bevel) {
  const g = new THREE.ExtrudeGeometry(rrPath(new THREE.Shape(), w - bevel * 2, d - bevel * 2, r), {
    depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

const easeOutBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

/* ---------- ตึก 4 ระดับ ---------- */
function makeBuilding(level, color, dark) {
  const g = new THREE.Group();
  const mat = (c, extra) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, ...extra });
  const add = (geo, m, x, y, z, cast = true) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const glass = dark ? '#2a2422' : '#7fd0ff';
  const walls = (cols, rows, tint) => {
    const win = mat(tint || color, { map: windowTexture(cols, rows, dark), roughness: 0.3 });
    const plain = mat(tint || color, { roughness: 0.3 });
    return [win, win, plain, plain, win, win];
  };
  const tint = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35);
  const Y0 = 0.1;
  if (level === 0) {
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 8), mat('#eeeeee'), 0, 0.55, 0);
    add(new THREE.BoxGeometry(0.5, 0.3, 0.02), mat(color, { side: THREE.DoubleSide }), 0.27, 0.95, 0);
    add(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 12), mat('#b08850'), 0, 0.04, 0);
    return g;
  }
  // ฐานรองสีเขียวแบบของเล่น
  add(roundedSlab(1.55, 1.25, 0.1, 0.12, 0.03), mat('#f3ecd8'), 0, 0, 0, false);
  add(roundedSlab(1.4, 1.1, 0.05, 0.1, 0.02), mat('#62b54c', { roughness: 0.8 }), 0, 0.09, 0, false);
  const roofMat = mat(color, { roughness: 0.25, metalness: 0.05 });
  const house = (x, w, doorSide) => {
    add(new THREE.BoxGeometry(w, 0.5, 0.62), mat('#fbf3e4'), x, Y0 + 0.28, 0);
    const roof = add(new THREE.ConeGeometry(w * 0.88, 0.48, 4), roofMat, x, Y0 + 0.78, 0);
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.62 / w * 1.05;
    add(new THREE.BoxGeometry(0.15, 0.28, 0.03), mat('#8a5a2b'), x + doorSide * w * 0.18, Y0 + 0.16, 0.32, false);
    add(new THREE.BoxGeometry(0.17, 0.17, 0.03), mat(glass, { roughness: 0.1 }), x - doorSide * w * 0.22, Y0 + 0.34, 0.32, false);
  };
  if (level === 1) {
    house(0, 0.8, 1);
  } else if (level === 2) {
    house(-0.36, 0.66, 1);
    house(0.36, 0.66, -1);
  } else if (level === 3) {
    add(new THREE.BoxGeometry(0.9, 1.5, 0.8), walls(3, 6, tint), -0.12, Y0 + 0.75, 0);
    add(new THREE.BoxGeometry(0.5, 0.8, 0.7), walls(2, 3, tint), 0.5, Y0 + 0.4, 0.05);
    add(new THREE.BoxGeometry(0.96, 0.07, 0.86), mat('#ffffff'), -0.12, Y0 + 1.53, 0);
  } else {
    add(new THREE.BoxGeometry(1.3, 0.55, 0.9), walls(5, 2, tint), 0, Y0 + 0.28, 0);
    add(new THREE.BoxGeometry(0.85, 2.3, 0.72), walls(3, 9, tint), 0, Y0 + 1.45, 0);
    add(new THREE.BoxGeometry(0.55, 0.3, 0.5), walls(2, 1, tint), 0, Y0 + 2.75, 0);
    add(new THREE.CylinderGeometry(0.015, 0.03, 0.7, 8), mat('#f7c948', { metalness: 0.8, roughness: 0.2 }), 0, Y0 + 3.25, 0);
  }
  return g;
}

// ตัวละครสัตว์น่ารัก: ลำตัวเป็นสีผู้เล่น หัวเป็นสีตามสัตว์ (หันหน้าไปทาง +z)
function makeCharacter(color, key) {
  const HEAD = { bear: '#9a6236', bunny: '#f6f1ea', frog: '#62c24d', cat: '#f2993e', penguin: '#2b2b36', pig: '#ffadc4' }[key];
  const g = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, ...o });
  const S = (r) => new THREE.SphereGeometry(r, 20, 14);
  const part = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  const shirt = M(color);
  const skin = M(HEAD);
  const dark = M('#1b1b1b', { roughness: 0.2, clearcoat: 1 });
  const white = M('#ffffff');
  const pink = M('#ff8fb0');
  // ฐานวงกลมสีผู้เล่น
  part(new THREE.CylinderGeometry(0.42, 0.45, 0.07, 28), M(color, { clearcoat: 1, roughness: 0.3 }), 0, 0.035, 0);
  // เท้า ตัว แขน
  part(S(0.11), skin, -0.14, 0.13, 0.1, 1, 0.7, 1.3);
  part(S(0.11), skin, 0.14, 0.13, 0.1, 1, 0.7, 1.3);
  part(S(0.3), key === 'penguin' ? skin : shirt, 0, 0.5, 0, 1, 1.15, 0.9);
  part(S(0.085), key === 'penguin' ? skin : shirt, -0.32, 0.52, 0.03, 1, 1.6, 1).rotation.z = 0.35;
  part(S(0.085), key === 'penguin' ? skin : shirt, 0.32, 0.52, 0.03, 1, 1.6, 1).rotation.z = -0.35;
  // หัว
  part(S(0.31), skin, 0, 1.02, 0, 1, 0.92, 0.96);
  const eyes = () => [-0.11, 0.11].forEach((x) => {
    part(S(0.05), dark, x, 1.06, 0.26);
    part(S(0.016), white, x + 0.015, 1.08, 0.305);
  });
  if (key === 'bear') {
    eyes();
    [-0.22, 0.22].forEach((x) => { part(S(0.11), skin, x, 1.27, -0.02); part(S(0.06), M('#d9a46a'), x, 1.27, 0.05); });
    part(S(0.13), M('#e8c9a0'), 0, 0.97, 0.24, 1, 0.8, 0.8);
    part(S(0.04), dark, 0, 1.0, 0.33, 1.3, 0.9, 0.8);
  } else if (key === 'bunny') {
    eyes();
    [-0.12, 0.12].forEach((x) => { part(S(0.1), skin, x, 1.46, 0, 0.85, 2.6, 0.55); part(S(0.06), pink, x, 1.46, 0.03, 0.7, 2.6, 0.4); });
    part(S(0.04), pink, 0, 0.99, 0.3);
    [-0.2, 0.2].forEach((x) => part(S(0.05), M('#ffb3c6'), x, 0.97, 0.24, 1, 0.7, 0.4));
  } else if (key === 'cat') {
    eyes();
    [-0.19, 0.19].forEach((x) => {
      const ear = part(new THREE.ConeGeometry(0.11, 0.24, 4), skin, x, 1.3, 0);
      ear.rotation.z = x > 0 ? -0.3 : 0.3;
      ear.rotation.y = Math.PI / 4;
    });
    part(S(0.035), pink, 0, 0.99, 0.3, 1.2, 0.8, 0.8);
    [-1, 1].forEach((d) => [0, 1].forEach((k) => {
      const w = part(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), dark, d * 0.25, 0.97 - k * 0.04, 0.24);
      w.rotation.z = Math.PI / 2 + d * (k ? -0.15 : 0.15);
    }));
    const tail = part(new THREE.TorusGeometry(0.14, 0.04, 8, 14, Math.PI * 1.3), skin, 0, 0.35, -0.3);
    tail.rotation.y = Math.PI / 2;
  } else if (key === 'frog') {
    [-0.15, 0.15].forEach((x) => {
      part(S(0.11), skin, x, 1.27, 0.05);
      part(S(0.085), white, x, 1.28, 0.1);
      part(S(0.045), dark, x, 1.28, 0.18);
    });
    part(new THREE.TorusGeometry(0.1, 0.012, 6, 14, Math.PI), dark, 0, 0.98, 0.29).rotation.z = Math.PI;
    [-0.2, 0.2].forEach((x) => part(S(0.045), pink, x, 0.98, 0.25, 1, 0.7, 0.4));
  } else if (key === 'penguin') {
    eyes();
    part(S(0.2), white, 0, 0.98, 0.14, 1, 0.8, 0.8);
    part(S(0.2), white, 0, 0.45, 0.17, 1, 1.5, 0.7);
    const beak = part(new THREE.ConeGeometry(0.06, 0.13, 10), M('#ff9f1c'), 0, 0.99, 0.33);
    beak.rotation.x = Math.PI / 2;
    const scarf = part(new THREE.TorusGeometry(0.22, 0.06, 10, 24), shirt, 0, 0.76, 0.02);
    scarf.rotation.x = Math.PI / 2;
  } else {
    eyes();
    [-0.2, 0.2].forEach((x) => {
      const ear = part(new THREE.ConeGeometry(0.1, 0.17, 4), skin, x, 1.27, 0.02);
      ear.rotation.z = x > 0 ? -0.5 : 0.5;
    });
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 16), M('#ff86a8'), 0, 0.97, 0.3, 1, 0.8, 1).rotation.x = Math.PI / 2;
    [-0.035, 0.035].forEach((x) => part(S(0.017), dark, x, 0.97, 0.345));
  }
  return g;
}

function makePawn(color, key) {
  if (key) return makeCharacter(color, key);
  const pts = [[0, 0], [0.38, 0], [0.4, 0.05], [0.37, 0.12], [0.2, 0.3], [0.13, 0.55], [0.12, 0.68], [0, 0.68]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12 });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), m);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 28, 20), m);
  head.position.y = 0.88;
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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const coarse = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = new THREE.Scene();
  // แสงสะท้อนจำลอง ให้ผิวมันและทองเงา
  {
    const envScene = new THREE.Scene();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 p; void main(){ vec3 top=vec3(.9,.92,1.), mid=vec3(.3,.24,.2), bot=vec3(.06,.04,.03); vec3 c = p.y>0. ? mix(mid, top, p.y) : mix(mid, bot, -p.y); gl_FragColor=vec4(c,1.); }',
    }));
    envScene.add(sky);
    [[0, 30, 0, 40, 40, 5], [-35, 15, 10, 14, 24, 4], [30, 12, -20, 12, 20, 3]].forEach(([x, y, z, w, h, k]) => {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.97, 0.9).multiplyScalar(k), side: THREE.DoubleSide }));
      panel.position.set(x, y, z);
      panel.lookAt(0, 0, 0);
      envScene.add(panel);
    });
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.03).texture;
    scene.environmentIntensity = 0.6;
    pm.dispose();
    sky.geometry.dispose();
  }
  renderer.setClearColor(0x000000, 0); // พื้นหลังโปร่งใส ให้เห็นสีฉากจาก CSS (เต็มจอ ไม่มีโต๊ะ)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 200);

  scene.add(new THREE.HemisphereLight('#fff4e0', '#8a6a4a', 0.45));
  const sun = new THREE.DirectionalLight('#fff0d8', 1.1);
  sun.position.set(-9, 20, 12);
  sun.castShadow = true;
  const sm = coarse ? 1024 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 5, far: 50 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  // โต๊ะไม้ และฐานกระดาน
  // เงานุ่ม ๆ ใต้กระดานให้ดูลอยอยู่บนฉาก
  {
    const c = canvasOf(256, 256);
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(128, 128, 60, 128, 128, 128);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 256, 256);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(H * 2 + 9, H * 2 + 9), new THREE.MeshBasicMaterial({ map: srgb(new THREE.CanvasTexture(c)), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = -0.62;
    scene.add(sh);
  }
  const gold = new THREE.MeshPhysicalMaterial({ color: '#d9960f', metalness: 0.85, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.15, envMapIntensity: 0.9 });
  const rim = new THREE.Mesh(new THREE.BoxGeometry(H * 2 + 1.8, 0.6, H * 2 + 1.8), gold);
  rim.position.y = -0.32;
  rim.castShadow = rim.receiveShadow = true;
  scene.add(rim);
  // กรอบทองโค้งมน ยกสูงรอบกระดาน
  {
    const out = H * 2 + 1.8;
    const shape = rrPath(new THREE.Shape(), out - 0.2, out - 0.2, 1.1);
    shape.holes.push(rrPath(new THREE.Path(), H * 2 + 0.3, H * 2 + 0.3, 0.12));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.1, bevelSegments: 4, curveSegments: 14 });
    geo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(geo, gold);
    ring.position.y = 0.0;
    ring.castShadow = ring.receiveShadow = true;
    scene.add(ring);
  }
  const slab = new THREE.Mesh(new THREE.BoxGeometry(H * 2, 0.3, H * 2), new THREE.MeshStandardMaterial({ color: '#3b2417', roughness: 0.7 }));
  slab.position.y = -0.02;
  slab.receiveShadow = true;
  scene.add(slab);

  // กลางกระดาน
  const feltCanvas = canvasOf(1024, 1024);
  const felt = new THREE.Mesh(new THREE.BoxGeometry(H * 2 - C * 2, 0.2, H * 2 - C * 2), [
    ...Array(2).fill(0).map(() => new THREE.MeshStandardMaterial({ color: '#17452f' })),
    new THREE.MeshBasicMaterial({ map: srgb(new THREE.CanvasTexture(feltCanvas)) }),
    ...Array(3).fill(0).map(() => new THREE.MeshStandardMaterial({ color: '#17452f' })),
  ]);
  felt.position.y = 0.12;
  felt.receiveShadow = true;
  scene.add(felt);
  const drawFelt = () => {
    const x = feltCanvas.getContext('2d');
    const g = x.createRadialGradient(512, 512, 40, 512, 512, 720);
    g.addColorStop(0, '#12a047');
    g.addColorStop(1, '#0a6a2b');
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
    x.globalAlpha = 0.9;
    x.strokeText('เกมส์เศรษฐี', 0, 40);
    x.fillText('เกมส์เศรษฐี', 0, 40);
    x.restore();
    felt.material[2].map.needsUpdate = true;
  };
  const deckMat = (c, label, icon) => {
    const cv = canvasOf(512, 320);
    const x = cv.getContext('2d');
    x.fillStyle = c;
    x.fillRect(0, 0, 512, 320);
    x.strokeStyle = '#fff';
    x.lineWidth = 14;
    x.strokeRect(14, 14, 484, 292);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = '110px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    x.fillText(icon, 256, 105);
    x.font = font(88);
    x.lineJoin = 'round';
    x.strokeStyle = '#3b2417';
    x.lineWidth = 16;
    x.strokeText(label, 256, 226);
    x.fillStyle = '#fff';
    x.fillText(label, 256, 226);
    return new THREE.MeshBasicMaterial({ map: srgb(new THREE.CanvasTexture(cv)) });
  };
  const decks = [];
  const makeDecks = () => {
    decks.forEach((d) => scene.remove(d));
    decks.length = 0;
    [['#e8761a', 'เสี่ยงโชค', '❓', -3.2, 0.5], ['#2468d6', 'ดวงชะตา', '💌', 3.2, -0.5]].forEach(([c, label, icon, x, rot]) => {
      const m = deckMat(c, label, icon);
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
  const tileMat = new THREE.MeshStandardMaterial({ color: '#d9c597', roughness: 0.8, envMapIntensity: 0.2 });
  const slabCache = new Map();
  const slabGeo = (w, d) => { const k = w + 'x' + d; if (!slabCache.has(k)) slabCache.set(k, roundedSlab(w, d, TOP + 0.02, 0.12, 0.035)); return slabCache.get(k); };
  const pickables = [];
  const ownerColors = {};
  tiles.forEach((t, i) => {
    const lay = tileLayout(i);
    const cv = canvasOf(Math.round(lay.w * PX), Math.round(lay.d * PX));
    const tex = srgb(new THREE.CanvasTexture(cv));
    tex.anisotropy = 4;
    const base = new THREE.Mesh(slabGeo(lay.w - 0.07, lay.d - 0.07), tileMat);
    base.position.set(lay.x, -0.02, lay.z);
    base.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(lay.w - 0.06, lay.d - 0.06), new THREE.MeshBasicMaterial({ map: tex }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(lay.x, TOP + 0.003, lay.z);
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
      if (!p || p.color !== pl.color || p.key !== pl.char) {
        if (p) scene.remove(p.mesh);
        p = { mesh: makePawn(pl.color, pl.char), color: pl.color, key: pl.char, tile: positions[id], visible: true, move: null, dest: null };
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
    const dx = p.dest.x - from.x, dz = p.dest.z - from.z;
    if (Math.hypot(dx, dz) > 0.05) p.mesh.rotation.y = Math.atan2(dx, dz);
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
  const DEF = { yaw: Math.PI / 4, pitch: 0.66 }; // วางกระดานแนวเฉียง 45° เห็นมุมเริ่มต้นอยู่ด้านล่าง
  let userMoved = false;
  const view = { yaw: DEF.yaw, pitch: DEF.pitch, dist: 30 };
  const target = new THREE.Vector3(2, 0.3, 2);
  let size = { w: 1, h: 1 };
  function fit() {
    const a = size.w / size.h;
    const tv = Math.tan((camera.fov * Math.PI) / 360);
    const k = Math.abs(Math.sin(view.yaw)) + Math.abs(Math.cos(view.yaw));
    const m = a > 1.4 ? 0.8 : 1.4; // จอกว้างให้กระดานเกือบเต็มความกว้าง
    const dh = ((H + m) * k) / (tv * a);
    const dv = ((H + m) * k * Math.sin(view.pitch) + (size.h < 520 ? 3 : a > 1.4 ? 2.4 : 1.8)) / tv;
    view.dist = Math.max(dh * 1.0, dv * 1.0);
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
    DEF.pitch = camera.aspect > 1.4 ? 0.5 : 0.66;
    if (!userMoved) view.pitch = DEF.pitch;
    fit();
    placeCamera();
  }
  function resetView() { userMoved = false; view.yaw = DEF.yaw; view.pitch = DEF.pitch; fit(); placeCamera(); }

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
    userMoved = true;
    view.yaw = Math.max(DEF.yaw - 0.7, Math.min(DEF.yaw + 0.7, view.yaw - dx * 0.005));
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
