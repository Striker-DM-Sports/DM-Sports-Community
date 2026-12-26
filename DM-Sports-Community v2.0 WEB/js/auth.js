/* ===== Authentifizierung, Registrierung, Datenschutz-Gate, Profil ===== */
(function () {
  const L = DM.L, esc = DM.esc, ui = DM.ui, db = DM.db, $ = id => document.getElementById(id);
  const A = DM.auth = {};
  const D = 864e5;
  const cancel = () => ({ id: 'x', label: L('Abbrechen', 'Cancel') });

  DM.rerender = () => { if (DM.view === 'app') DM.chat.build(); else if (DM.view === 'start') A.showStart(); };

  DM.start = async () => {
    ui.apply(); ui.initNet();
    await DM.initDB();
    DM.onChange(() => {
      if (DM.uid) { if (A.watch()) return; DM.chat.update(); }
      if (DM.admin && DM.admin.isOpen()) DM.admin.render();
    });
    const c = localStorage.getItem('dm_session');
    if (c) { const e = await A.enter(c); if (!DM.uid) A.showStart(e || undefined); return; }
    A.showStart();
  };

  A.showStart = msg => {
    if (DM.watermark) DM.watermark.flash();
    DM.view = 'start';
    $('app').innerHTML = `
    <div class="start"><button class="ib set-btn" id="stSet">⚙</button>
    <div class="card login">
      <h1 class="logo"><span>DM Sports</span> Community</h1>
      <label>${L('Admin-Code', 'Admin code')}<input id="adminCode" type="password" autocomplete="off" maxlength="30" spellcheck="false"></label>
      <label>${L('Benutzer-Code', 'User code')}<input id="userCode" type="password" autocomplete="off" maxlength="30" spellcheck="false"></label>
      <label class="chk"><input type="checkbox" id="showC"> ${L('Codes anzeigen', 'Show codes')}</label>
      <div class="err" id="stErr">${msg ? esc(msg) : ''}</div>
      <button class="btn primary big" id="stGo">${L('Weiter', 'Continue')}</button>
      <button class="link" id="stGen">${L('Neuen Benutzer-Code erzeugen', 'Generate new user code')}</button>
      <small class="muted">${DM.mode === 'firebase' ? '☁ Firebase' : '💾 localStorage (Demo-Modus)'}</small>
    </div></div>`;
    $('stSet').onclick = ui.settings;
    $('showC').onchange = e => { $('adminCode').type = $('userCode').type = e.target.checked ? 'text' : 'password'; };
    const go = async () => {
      const a = $('adminCode').value.trim(), u = $('userCode').value.trim();
      if ((!a && !u) || (a && u)) { $('stErr').textContent = L('Bitte genau EIN Feld ausfüllen.', 'Please fill exactly ONE field.'); return; }
      const e = await A.enter(a || u, a ? 'admin' : 'user');
      if (!DM.uid) $('stErr') && ($('stErr').textContent = e || '');
    };
    $('stGo').onclick = go;
    ['adminCode', 'userCode'].forEach(i => $(i).addEventListener('keydown', e => { if (e.key === 'Enter') go(); }));
    $('stGen').onclick = async () => {
      const code = await DM.genCode('user');
      const r = await ui.open({
        title: L('Dein neuer Benutzer-Code', 'Your new user code'),
        html: `<div class="warn">⚠ ${L('Code gut aufbewahren! Bei Verlust kein Zugriff, keine Zurücksetzung, keine Hilfe vom Admin.', 'Keep your code safe! If lost: no access, no reset, no help from admins.')}</div><input class="codebox" readonly value="${esc(code)}">`,
        actions: [{ id: 'u', label: L('Verwenden', 'Use'), cls: 'primary' }],
        mount: body => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = '📋 ' + L('Kopieren', 'Copy'); b.onclick = () => ui.copy(code); body.append(b); }
      });
      if (r && r.action === 'u') $('userCode').value = code;
    };
  };

  // Code prüfen → Login oder Registrierung. Rückgabe: Fehlertext | null (ok) | ''
  A.enter = async (code, role) => {
    const h = await DM.hash(code);
    const rec = db.get('codes', h), tomb = db.get('tombs', h);
    if (!rec) {
      if (tomb && tomb.type === 'user') return L('Dieses Konto wurde gelöscht. Grund: ', 'This account was deleted. Reason: ') + tomb.reason;
      return L('Ungültiger Code!', 'Invalid code!');
    }
    if (role && rec.role !== role) return L('Ungültiger Code!', 'Invalid code!');
    const u = db.get('users', h);
    return u ? A.login(u, code) : A.register(h, code, rec.role);
  };

  A.login = async (u, code) => {
    if (DM.isBanned(u)) return L('Dein Konto ist gesperrt bis ', 'Your account is banned until ') + ui.fmt(u.ban.until) + '. ' + L('Grund: ', 'Reason: ') + u.ban.reason;
    DM.uid = u.id; DM.code = code; localStorage.setItem('dm_session', code);
    if (!u.privacyAccepted) {
      const r = await ui.open({
        title: '⚠ ' + L('Datenschutz', 'Privacy'), wide: true, dismiss: false,
        html: `<div class="warn big">${L('Datenschutz nicht vorhanden! Keine Verschlüsselung, Admins können alles sehen und löschen, keine Datensicherung!', 'No privacy! No encryption, admins can see and delete everything, no backups!')}</div>`,
        actions: [{ id: 'ok', label: L('Verstanden & Akzeptieren', 'Understood & Accept'), cls: 'primary big' }]
      });
      if (!r) { A.logout(); return ''; }
      await db.update('users', u.id, { privacyAccepted: true });
    }
    const me = DM.me; if (me && me.sound !== undefined) { DM.settings.sound = me.sound; }
    DM.chat.build(); if (DM.watermark) { DM.watermark.flash(); DM.watermark.refresh(); }
    return null;
  };

  A.register = async (h, code, role) => {
    const isA = role === 'admin';
    const r = await ui.open({
      title: L('Registrierung', 'Registration'),
      html: `<div class="warn">⚠ ${L('Code gut aufbewahren! Bei Verlust kein Zugriff, keine Zurücksetzung, keine Hilfe vom Admin.', 'Keep your code safe! If lost: no access, no reset, no help from admins.')}</div>
      <label>${L('Anzeigename', 'Display name')}<input name="dn" maxlength="24"></label>
      ${isA ? '' : `<label>@${L('benutzername', 'username')}<input name="un" maxlength="20" placeholder="a-z, A-Z, 0-9, _, -, ."></label>`}
      <label class="chk"><input type="checkbox" name="ok"> ${L('Ich habe verstanden: Code verloren = Zugriff verloren.', 'I understand: lost code = lost access.')}</label>`,
      actions: [cancel(), {
        id: 'ok', label: L('Registrieren', 'Register'), cls: 'primary', validate: v => {
          if (!v.ok) return L('Bitte die Warnung bestätigen!', 'Please confirm the warning!');
          const dn = v.dn.trim(); if (dn.length < 2) return L('Anzeigename: min. 2 Zeichen', 'Display name: min. 2 characters');
          if (!isA) {
            const un = DM.norm(v.un);
            if (!DM.HRE.test(un) || un.length < 3 || un.length > 20) return L('@benutzername: 3-20 Zeichen (a-z, A-Z, 0-9, _, -, .)', '@username: 3-20 chars (a-z, A-Z, 0-9, _, -, .)');
            if (db.all('users').some(x => x.username === un)) return L('@benutzername bereits vergeben', '@username already taken');
          }
        }
      }]
    });
    if (!r || r.action !== 'ok') return '';
    const now = Date.now();
    await db.set('users', h, {
      role, displayName: r.values.dn.trim(), username: isA ? null : DM.norm(r.values.un), bio: '', avatar: '', status: 'online',
      notif: true, sound: true, created: now, displayNameChangedAt: now, usernameChangedAt: now, usernameChanges: 0,
      canChangeUsername: false, ban: null, friends: [], blocked: [], privacyAccepted: false
    });
    await db.update('codes', h, { used: true });
    return A.login(db.get('users', h), code);
  };

  A.logout = () => {
    DM.uid = null; DM.code = null; localStorage.removeItem('dm_session');
    DM.chat.seen = null; DM.admin && DM.admin.close();
  };

  // Laufende Prüfung: Konto gelöscht / gebannt → rauswerfen
  A.watch = () => {
    const u = DM.me;
    if (!u) {
      const t = db.get('tombs', DM.uid); A.logout();
      A.showStart(t ? L('Dein Konto wurde gelöscht. Grund: ', 'Your account was deleted. Reason: ') + t.reason : undefined); return true;
    }
    if (DM.isBanned(u)) {
      const m = L('Dein Konto ist gesperrt bis ', 'Your account is banned until ') + ui.fmt(u.ban.until) + '. ' + L('Grund: ', 'Reason: ') + u.ban.reason;
      A.logout(); A.showStart(m); return true;
    }
    return false;
  };

  A.profile = () => {
    const u = DM.me, isA = u.role === 'admin', now = Date.now();
    const dnLeft = Math.ceil((u.displayNameChangedAt + 30 * D - now) / D);
    const unLeft = Math.ceil((u.usernameChangedAt + 365 * D - now) / D);
    const ch = u.usernameChanges || 0;
    const unOpen = isA || u.canChangeUsername || (ch < 5 && unLeft <= 0);
    let unHint = '';
    if (!isA) unHint = u.canChangeUsername ? L('Admin hat eine Änderung freigegeben.', 'Admin allowed a change.')
      : ch >= 5 ? L('Maximal 5 Änderungen erreicht.', 'Maximum of 5 changes reached.')
        : unLeft > 0 ? `${L('Nächste Änderung in', 'Next change in')} ${unLeft} ${L('Tagen', 'days')} (${5 - ch}× ${L('übrig', 'left')})` : `${5 - ch}× ${L('übrig', 'left')}`;
    const st = v => u.status === v ? 'selected' : '';
    ui.open({
      title: L('Profil', 'Profile'), wide: true,
      html: `<div class="prof-top"><span id="pvAv">${ui.avatar(u, 72)}</span><div><b>${esc(u.displayName)}</b><div class="muted">${isA ? 'Admin' : '@' + esc(u.username)}</div></div></div>
      <label>${L('Profilbild (URL oder Base64)', 'Avatar (URL or Base64)')}<input name="av" value="${esc(u.avatar)}"></label>
      <input type="file" id="pfFile" accept="image/*">
      <label>${L('Anzeigename', 'Display name')}<input name="dn" maxlength="24" value="${esc(u.displayName)}" ${dnLeft > 0 ? 'disabled' : ''}></label>
      ${dnLeft > 0 ? `<small class="muted">${L('Nächste Änderung in', 'Next change in')} ${dnLeft} ${L('Tagen (alle 30 Tage)', 'days (every 30 days)')}</small>` : ''}
      ${isA ? '' : `<label>@${L('benutzername', 'username')}<input name="un" maxlength="20" value="${esc(u.username)}" ${unOpen ? '' : 'disabled'}></label><small class="muted">${unHint}</small>`}
      <label>Bio<textarea name="bio" rows="2" maxlength="200">${esc(u.bio)}</textarea></label>
      <label>Status<select name="status"><option value="online" ${st('online')}>🟢 Online</option><option value="away" ${st('away')}>🟡 ${L('Abwesend', 'Away')}</option><option value="dnd" ${st('dnd')}>🔴 ${L('Nicht stören', 'Do not disturb')}</option></select></label>
      <label class="chk"><input type="checkbox" name="notif" ${u.notif !== false ? 'checked' : ''}> ${L('Benachrichtigungen', 'Notifications')}</label>
      <label class="chk"><input type="checkbox" name="sound" ${DM.settings.sound ? 'checked' : ''}> ${L('Ton', 'Sound')}</label>
      <label>${isA ? 'Admin-Code' : L('Dein Code (30 Zeichen)', 'Your code (30 chars)')}
        <div class="inl"><input id="pfCode" type="password" readonly value="${esc(DM.code)}"><button class="btn sm" id="pfShow" type="button">👁</button><button class="btn sm" id="pfCopy" type="button">📋</button></div></label>`,
      actions: [cancel(), {
        id: 'ok', label: L('Speichern', 'Save'), cls: 'primary', validate: v => {
          const av = v.av.trim(); if (av && !/^(https?:|data:image\/)/.test(av)) return L('Bild: URL (http/https) oder Base64 (data:image)', 'Image: URL (http/https) or Base64');
          if (v.dn.trim() !== u.displayName) {
            if (dnLeft > 0) return L('Anzeigename aktuell nicht änderbar', 'Display name cannot be changed yet');
            if (v.dn.trim().length < 2) return L('Anzeigename: min. 2 Zeichen', 'Display name: min. 2 characters');
          }
          if (!isA && DM.norm(v.un) !== u.username) {
            if (!unOpen) return L('@benutzername aktuell nicht änderbar', '@username cannot be changed');
            const un = DM.norm(v.un);
            if (!DM.HRE.test(un) || un.length < 3 || un.length > 20) return L('@benutzername: 3-20 Zeichen (a-z, A-Z, 0-9, _, -, .)', '@username: 3-20 chars (a-z, A-Z, 0-9, _, -, .)');
            if (db.all('users').some(x => x.username === un)) return L('@benutzername bereits vergeben', '@username already taken');
          }
        }
      }],
      mount: body => {
        const $b = s => body.querySelector(s);
        $b('#pfFile').onchange = e => e.target.files[0] && ui.pickImage(e.target.files[0], d => { $b('[name=av]').value = d; $b('#pvAv').innerHTML = ui.avatar({ displayName: u.displayName, avatar: d }, 72); });
        $b('#pfShow').onclick = () => { const i = $b('#pfCode'); i.type = i.type === 'password' ? 'text' : 'password'; };
        $b('#pfCopy').onclick = () => ui.copy(DM.code);
      }
    }).then(async r => {
      if (!r || r.action !== 'ok') return;
      const v = r.values, patch = { avatar: v.av.trim(), bio: v.bio.trim().slice(0, 200), status: v.status, notif: v.notif };
      if (v.dn.trim() !== u.displayName) { patch.displayName = v.dn.trim(); patch.displayNameChangedAt = Date.now(); }
      if (!isA && DM.norm(v.un) !== u.username) {
        patch.username = DM.norm(v.un); patch.usernameChangedAt = Date.now(); patch.usernameChanges = ch + 1; patch.canChangeUsername = false;
      }
      await db.update('users', u.id, patch);
      ui.save({ sound: v.sound });
      ui.toast(L('Profil gespeichert', 'Profile saved'));
    });
  };
})();
