const firebaseConfig = {
  apiKey: "AIzaSyBtxCixvPeePiOUFmAVbOUEL0i9sprGxQo",
  authDomain: "https://firebaseapp.com",
  projectId: "dm-sports-comunity",
  storageBucket: "dm-sports-comunity.firebasestorage.app",
  messagingSenderId: "1044511455246",
  appId: "1:1044511455246:web:e1b90940c4b08cd5cfa45f",
  measurementId: "G-L7QGX4BTC3"
};

window.DM = window.DM || {};
(function () {
  const CHARSET = '1234567890qwertzuiopasdfghjklyxcvbnm.QWERTZUIOPASDFGHJKLYXCVBNM+/<>!@#€%&()-?';
  const TEST_ADMIN = '7Kp9#mX2$qW5!rT8@uY3%eR6&zA1_?';
  DM.CHARSET = CHARSET;
  DM.TEST_ADMIN = TEST_ADMIN;
  DM.HRE = /^[a-zA-Z0-9_.-]{3,20}$/;
  DM.norm = s => String(s || '').trim().replace(/^@/, '').toLowerCase();
  DM.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  DM.rid = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint32Array(2))).map(n => n.toString(36)).join('');
  DM.isBanned = o => !!(o && o.ban && o.ban.until > Date.now());
  DM.canAdmin = u => !!u && u.role === 'admin';
  DM.canModerate = u => !!u && ['admin', 'moderator'].includes(u.role);
  DM.useFirebase = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);
  DM.mode = 'local';
  DM.uid = null;
  Object.defineProperty(DM, 'me', { get() { return DM.uid ? DM.db.get('users', DM.uid) : null; } });

  // Existing v1 collections stay intact; feedback is additive.
  const COLS = ['users', 'groups', 'messages', 'tabs', 'codes', 'tombs', 'feedback', 'channels', 'channelPosts', 'channelReports', 'channelReviews', 'channelFollows', 'stories', 'storyReplies', 'watermarkRequests'];
  const cache = {}; COLS.forEach(c => cache[c] = {});
  const listeners = [];
  let nt;
  const notify = () => { clearTimeout(nt); nt = setTimeout(() => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }), 30); };
  DM.onChange = fn => listeners.push(fn);
  const LS = 'dm_db_v1';
  let fs = null;
  const loadLocal = () => { try { const d = JSON.parse(localStorage.getItem(LS) || '{}'); COLS.forEach(c => cache[c] = d[c] || {}); } catch (e) { } };
  const saveLocal = () => localStorage.setItem(LS, JSON.stringify(cache));

  DM.db = {
    all: c => Object.values(cache[c]),
    get: (c, id) => cache[c][id] || null,
    async set(c, id, data) {
      data.id = id; cache[c][id] = data; notify();
      if (fs) await fs.setDoc(fs.doc(fs.db, c, id), JSON.parse(JSON.stringify(data))); else saveLocal();
      return data;
    },
    async update(c, id, patch) { const o = cache[c][id]; if (!o) return; return DM.db.set(c, id, Object.assign({}, o, patch)); },
    async del(c, id) {
      delete cache[c][id]; notify();
      if (fs) await fs.deleteDoc(fs.doc(fs.db, c, id)); else saveLocal();
    }
  };

  DM.hash = async s => {
    if (window.crypto && crypto.subtle) {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
      return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
    return 'x' + h.toString(16) + s.length;
  };

  // 30 Zeichen, kryptografisch zufällig (Rejection Sampling), global unique
  DM.genCode = async role => {
    const n = CHARSET.length, lim = Math.floor(4294967296 / n) * n;
    for (;;) {
      let s = '';
      while (s.length < 30) {
        for (const v of crypto.getRandomValues(new Uint32Array(40))) if (v < lim && s.length < 30) s += CHARSET[v % n];
      }
      const h = await DM.hash(s);
      if (!DM.db.get('codes', h) && !DM.db.get('tombs', h)) {
        await DM.db.set('codes', h, { role, created: Date.now(), used: false });
        return s;
      }
    }
  };

  DM.initDB = async () => {
    if (DM.useFirebase) {
      try {
        const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
        const [app, store] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-firestore.js')]);
        const db = store.getFirestore(app.initializeApp(firebaseConfig));
        fs = Object.assign({ db }, store);
        await Promise.all(COLS.map(c => new Promise(res => {
          let first = true;
          store.onSnapshot(store.collection(db, c), snap => {
            const o = {}; snap.forEach(d => o[d.id] = d.data()); cache[c] = o; notify();
            if (first) { first = false; res(); }
          }, err => { console.error(err); if (first) { first = false; res(); } });
        })));
        DM.mode = 'firebase';
      } catch (e) {
        console.error('Firebase-Fehler → localStorage-Fallback', e);
        fs = null; DM.useFirebase = false; loadLocal(); DM.mode = 'local';
      }
    }
    if (!DM.useFirebase) {
      loadLocal(); DM.mode = 'local';
      addEventListener('storage', e => { if (e.key === LS) { loadLocal(); notify(); } });
    }
    // Seed: Test-Admin-Code + fixe Reiter
    const th = await DM.hash(TEST_ADMIN);
    if (!DM.db.get('codes', th) && !DM.db.get('users', th)) await DM.db.set('codes', th, { role: 'admin', created: Date.now(), used: false, seed: true });
    const tabs = [
      ['striker27', 'Striker 27', 'Admins only', 'Admin-Ankündigungen und wichtige Updates.'],
      ['allgemein', 'DM-Sports Allgemein', 'Admins only', 'Allgemeine Ankündigungen von DM-Sports.'],
      ['test', 'Test-Reiter', 'all', 'Offener Community-Bereich.'],
      ['striker27-forum', 'Striker 27 FORUM', 'all', 'Offenes Forum für die Striker 27 Community.'],
      ['allgemein-forum', 'ALLGEMIN FORUM', 'all', 'Offenes Forum für alle Mitglieder.']
    ];
    for (let i = 0; i < tabs.length; i++) {
      const [id, name, write, description] = tabs[i];
      const old = DM.db.get('tabs', id);
      if (!old) await DM.db.set('tabs', id, { name, description, fixed: true, write, sandbox: write === 'all', order: i });
      else if (old.write === undefined) await DM.db.update('tabs', id, {
        description: old.description || description,
        write: id === 'striker27' || id === 'allgemein' ? 'admins' : (old.sandbox ? 'all' : 'admins'),
        fixed: id === 'striker27' || id === 'allgemein' || id === 'test' ? true : !!old.fixed
      });
    }
  };
})();
