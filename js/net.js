/* เล่นออนไลน์ผ่าน WebRTC (PeerJS) โฮสต์เป็นผู้ตัดสินกติกา ผู้เล่นอื่นส่งคำสั่งมาให้โฮสต์ */
(function (root) {
  const PREFIX = 'rich-th-';
  const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }];
  // ถ้ามี TURN ของตัวเอง ใส่เพิ่มในลิสต์นี้เพื่อให้ต่อได้แม้อยู่หลัง NAT เข้มงวด

  function options() {
    const q = new URLSearchParams(location.search);
    const o = { debug: 0, config: { iceServers: ICE } };
    if (q.get('peerhost')) {
      Object.assign(o, { host: q.get('peerhost'), port: +q.get('peerport') || 9000, path: q.get('peerpath') || '/', secure: q.get('peersecure') === '1' });
    }
    return o;
  }
  const newCode = () => Array.from({ length: 5 }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join('');
  const clean = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  const available = () => !!(root.peerjs && root.peerjs.Peer);

  const Net = {
    role: 'off', // off | host | guest
    me: 0,
    code: '',
    peer: null,
    conns: new Map(), // ผู้เล่น index -> connection (เฉพาะโฮสต์)
    host: null, // connection ไปหาโฮสต์ (เฉพาะผู้เล่นที่เข้าร่วม)
    available,
    clean,

    // handlers: { onOpen(code), onJoin(conn, hello), onMsg(idx, msg), onLeave(conn), onError(text) }
    hostRoom(h, tries = 0) {
      Net.close();
      Net.role = 'host';
      Net.me = 0;
      const code = newCode();
      const peer = new root.peerjs.Peer(PREFIX + code, options());
      Net.peer = peer;
      peer.on('open', () => { Net.code = code; h.onOpen(code); });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id' && tries < 5) { peer.destroy(); Net.hostRoom(h, tries + 1); return; }
        h.onError(err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error'
          ? 'ต่ออินเทอร์เน็ตหรือเซิร์ฟเวอร์จับคู่ไม่ได้' : 'สร้างห้องไม่สำเร็จ (' + err.type + ')');
      });
      peer.on('connection', (conn) => {
        conn.on('data', (msg) => {
          if (msg && msg.t === 'hello') h.onJoin(conn, msg);
          else if (msg) h.onMsg(conn, msg);
        });
        conn.on('close', () => h.onLeave(conn));
        conn.on('error', () => h.onLeave(conn));
      });
    },

    // handlers: { onOpen(), onMsg(msg), onClose(), onError(text) }
    joinRoom(code, name, h) {
      Net.close();
      Net.role = 'guest';
      code = clean(code);
      const peer = new root.peerjs.Peer(options());
      Net.peer = peer;
      let opened = false;
      const timer = setTimeout(() => { if (!opened) { h.onError('ต่อห้องไม่ติด ลองตรวจรหัสหรืออินเทอร์เน็ต'); Net.close(); } }, 15000);
      peer.on('error', (err) => {
        clearTimeout(timer);
        h.onError(err.type === 'peer-unavailable' ? 'ไม่พบห้องรหัสนี้' : 'ต่อห้องไม่สำเร็จ (' + err.type + ')');
      });
      peer.on('open', () => {
        const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        Net.host = conn;
        conn.on('open', () => { opened = true; clearTimeout(timer); conn.send({ t: 'hello', name }); h.onOpen(); });
        conn.on('data', (msg) => h.onMsg(msg));
        conn.on('close', () => { if (Net.role === 'guest') h.onClose(); });
      });
    },

    send(msg) { if (Net.host && Net.host.open) Net.host.send(msg); },
    sendTo(conn, msg) { if (conn && conn.open) conn.send(msg); },
    broadcast(msg) { Net.conns.forEach((c) => { if (c.open) c.send(msg); }); },
    close() {
      Net.role = 'off';
      Net.conns.clear();
      Net.host = null;
      Net.code = '';
      if (Net.peer) { try { Net.peer.destroy(); } catch { /* ปิดแล้ว */ } Net.peer = null; }
    },
  };
  root.Net = Net;
})(this);
