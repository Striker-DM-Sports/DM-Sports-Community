/* ===== Chat: Reiter, Community, Gruppen, DMs, Freunde ===== */
(function () {
  const L = DM.L, esc = DM.esc, ui = DM.ui, db = DM.db, norm = DM.norm, HRE = DM.HRE, $ = id => document.getElementById(id);
  const C = DM.chat = { tab: localStorage.getItem('dm_tab') || 'striker27', active: null, seen: null, tombSeen: null, startT: 0 };
  const isAdmin = () => !!DM.me && DM.me.role === 'admin';
  const nm = u => u ? esc(u.displayName) : `<i>${L('[gelöscht]', '[deleted]')}</i>`;
  const dmId = (a, b) => 'd:' + [a, b].sort().join('_');
  const cancelBtn = () => ({ id: 'x', label: L('Abbrechen', 'Cancel') });
  const ST = { online: '🟢 Online', away: '🟡 ' + 'Away', dnd: '🔴 DND' };
  const blockedTxt = () => L('wurde gesperrt', 'was blocked');
  const rk = () => 'dm_read_' + DM.uid;
  const reads = () => { try { return JSON.parse(localStorage.getItem(rk()) || '{}'); } catch (e) { return {}; } };
  const markRead = id => { const r = reads(); r[id] = Date.now(); localStorage.setItem(rk(), JSON.stringify(r)); };
  const unread = id => { const t = reads()[id] ?? DM.me.created; return db.all('messages').filter(m => m.chat === id && m.from !== DM.uid && m.ts > t && !m.del).length; };
  const visible = () => matchMedia('(min-width:761px)').matches || $('main').classList.contains('has-chat');
  const msgsOf = id => db.all('messages').filter(m => m.chat === id).sort((a, b) => a.ts - b.ts);

  // Chat-Infos & Rechte
  C.info = id => {
    const me = DM.me; if (!id || !me) return null;
    const t = id[0], k = id.slice(2);
    if (t === 'c') {
      const tb = db.get('tabs', k); if (!tb) return null;
      const w = isAdmin() || !!tb.sandbox;
      return { type: 'c', name: tb.name, icon: '📢', canRead: true, canWrite: w, canPin: w, sub: tb.sandbox ? L('Sandbox – alle dürfen schreiben', 'Sandbox – everyone can write') : L('Standard-Community · nur Admins schreiben', 'Default community · admins write only') };
    }
    if (t === 'g') {
      const g = db.get('groups', k); if (!g) return null;
      const mem = g.members.includes(me.id), own = g.owner === me.id, locked = DM.isBanned(g);
      if (!mem && !isAdmin()) return null;
      const w = mem && !locked && (g.perms.write === 'all' || own);
      return { type: 'g', g, mem, own, locked, name: g.name, avatar: g.avatar, canRead: !locked || own || isAdmin(), canWrite: w, canPin: w, sub: `@${g.handle} · ${g.members.length} ${L('Mitglieder', 'members')}` };
    }
    if (t === 'd') {
      const [a, b] = k.split('_'); if (me.id !== a && me.id !== b) return null;
      const o = db.get('users', a === me.id ? b : a);
      return { type: 'd', other: o, name: o ? o.displayName : L('[gelöscht]', '[deleted]'), canRead: true, canWrite: !!o && !DM.isBanned(o), canPin: true, sub: o ? (DM.isBanned(o) ? blockedTxt() : '@' + (o.username || 'admin')) : '' };
    }
    return null;
  };

  C.build = () => {
    DM.view = 'app';
    if (!C.seen) { C.seen = new Set(db.all('messages').map(m => m.id)); C.tombSeen = new Set(db.all('tombs').map(t => t.id)); C.startT = Date.now(); }
    if (!db.get('tabs', C.tab)) C.tab = 'striker27';
    C.active = 'c:' + C.tab;
    $('app').innerHTML = `
    <header class="top"><div class="brand">DM <b>Sports</b></div><nav id="tabs" class="tabs"></nav>
      <div class="tools"><button id="bTheme" class="ib" title="Theme">🎨</button>${isAdmin() ? '<button id="bAdmin" class="btn sm adm">🛡 Admin</button>' : ''}
      <button id="bSet" class="ib" title="${L('Einstellungen', 'Settings')}">⚙</button><button id="bProf" class="ib prof" title="${L('Profil', 'Profile')}"></button><button id="bOut" class="ib" title="Logout">⏻</button></div></header>
    <div class="main" id="main">
      <aside class="side"><div class="search"><input id="q" placeholder="@${L('benutzername suchen', 'search username')}" autocomplete="off"><button id="qb" class="btn sm primary">🔎</button></div><div id="sideList"></div></aside>
      <section class="chat"><div class="chead" id="chead"></div><div id="pinned"></div><div class="msgs" id="msgs"></div>
        <form class="composer" id="comp"><input id="msgIn" autocomplete="off" maxlength="2000"><button class="btn primary">➤</button></form></section>
    </div>`;
    $('bTheme').onclick = ui.cycleTheme; $('bSet').onclick = ui.settings; $('bProf').onclick = DM.auth.profile;
    $('bOut').onclick = () => { DM.auth.logout(); DM.auth.showStart(); };
    if ($('bAdmin')) $('bAdmin').onclick = () => DM.admin.open();
    const search = () => {
      const h = norm($('q').value); if (!h) return;
      const u = db.all('users').find(x => x.username === h);
      if (!u) return ui.toast(L('Nutzer nicht gefunden (exakter @benutzername nötig)', 'User not found (exact @username required)'));
      $('q').value = ''; C.userCard(u.id);
    };
    $('qb').onclick = search; $('q').addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
    $('comp').onsubmit = send;
    $('sideList').onclick = e => {
      const a = e.target.closest('[data-act]'); if (a && a.dataset.act === 'newg') return C.newGroup();
      const c = e.target.closest('[data-chat]'); if (c) return C.open(c.dataset.chat);
      const d = e.target.closest('[data-dm]'); if (d) C.openDM(d.dataset.dm);
    };
    $('tabs').onclick = async e => {
      const b = e.target.closest('[data-tab]'); if (!b) return;
      if (b.dataset.tab === '+') {
        const r = await ui.open({
          title: L('Neuer Reiter', 'New tab'), html: `<label>Name<input name="n" maxlength="24"></label>`,
          actions: [cancelBtn(), { id: 'ok', label: L('Hinzufügen', 'Add'), cls: 'primary', validate: v => v.n.trim().length < 2 ? L('Name zu kurz', 'Name too short') : '' }]
        });
        if (r && r.action === 'ok') { const id = DM.rid(); await db.set('tabs', id, { name: r.values.n.trim(), fixed: false, sandbox: false, order: Date.now() }); }
        return;
      }
      C.tab = b.dataset.tab; localStorage.setItem('dm_tab', C.tab);
      C.active = 'c:' + C.tab; $('main').classList.remove('has-chat'); markRead(C.active); renderTabs(); renderSide(); renderChat(true);
    };
    wireMsgs();
    C.update(true);
  };

  C.open = id => {
    if (!C.info(id)) return;
    C.active = id; markRead(id); $('main').classList.add('has-chat'); renderSide(); renderChat(true);
  };
  C.openDM = uid => C.open(dmId(DM.uid, uid));

  C.update = force => {
    if (!$('main')) return;
    if (!db.get('tabs', C.tab)) C.tab = 'striker27';
    notifyNew();
    if (!C.info(C.active)) { C.active = 'c:' + C.tab; $('main').classList.remove('has-chat'); force = true; }
    renderTabs(); renderSide(); renderChat(force); $('bProf').innerHTML = ui.avatar(DM.me, 30);
  };

  function notifyNew() {
    const me = DM.me;
    db.all('messages').forEach(m => {
      if (C.seen.has(m.id)) return; C.seen.add(m.id);
      if (m.from === me.id || m.del || m.chat[0] === 'c') return;
      const inf = C.info(m.chat); if (!inf || !inf.canRead) return;
      if (m.chat === C.active && document.visibilityState === 'visible' && visible()) { markRead(m.chat); return; }
      if (me.notif !== false && me.status !== 'dnd') {
        ui.beep(); const s = db.get('users', m.from);
        ui.toast(`💬 ${s ? s.displayName : '?'}: ${m.text.slice(0, 40)}`);
      }
    });
    db.all('tombs').forEach(t => {
      if (t.type !== 'group' || C.tombSeen.has(t.id)) return; C.tombSeen.add(t.id);
      if (t.ts > C.startT - 5000 && t.members.includes(me.id)) ui.toast(`${t.name}: ${L('Gruppe wurde gelöscht', 'group was deleted')}` + (t.owner === me.id || isAdmin() ? ` – ${L('Grund', 'Reason')}: ${t.reason}` : ''));
    });
  }

  function renderTabs() {
    $('tabs').innerHTML = db.all('tabs').sort((a, b) => (a.order ?? 1e15) - (b.order ?? 1e15)).map(t => `<button class="tab ${t.id === C.tab ? 'on' : ''}" data-tab="${t.id}">${esc(t.name)}</button>`).join('') +
      (isAdmin() ? `<button class="tab add" data-tab="+" title="${L('Reiter hinzufügen', 'Add tab')}">＋</button>` : '');
  }

  const item = (id, ico, title, sub, badge, cls = '') => `<div class="it ${cls} ${C.active === id ? 'on' : ''}" data-chat="${id}">${ico}<div class="tx"><b>${title}</b><small>${sub || ''}</small></div>${badge ? `<span class="bd">${badge}</span>` : ''}</div>`;

  function renderSide() {
    const me = DM.me, h = [], cid = 'c:' + C.tab, tb = db.get('tabs', C.tab);
    h.push(`<div class="sec">${L('Community', 'Community')}</div>` + item(cid, '<span class="ico">📌</span>', esc(tb.name), tb.sandbox ? 'Sandbox' : L('Standard-Community', 'Default community'), unread(cid), 'pinned'));
    h.push(`<div class="sec"><span>${L('Gruppen', 'Groups')}</span><button class="mini" data-act="newg" title="${L('Neue Gruppe', 'New group')}">＋</button></div>`);
    const gs = db.all('groups').filter(g => g.tab === C.tab && g.members.includes(me.id));
    gs.forEach(g => {
      const lk = DM.isBanned(g);
      if (lk && g.owner !== me.id && !isAdmin()) h.push(`<div class="it off"><span class="ico">🔒</span><div class="tx"><b>${esc(g.name)}</b><small>${blockedTxt()}</small></div></div>`);
      else h.push(item('g:' + g.id, ui.avatar(g, 34), esc(g.name) + (lk ? ' 🔒' : ''), '@' + esc(g.handle), unread('g:' + g.id)));
    });
    if (!gs.length) h.push(`<div class="muted pad">${L('Keine Gruppen', 'No groups')}</div>`);
    h.push(`<div class="sec">${L('Direktnachrichten', 'Direct messages')}</div>`);
    const last = {};
    db.all('messages').forEach(m => { if (m.chat[0] === 'd' && m.chat.slice(2).split('_').includes(me.id) && (!last[m.chat] || last[m.chat].ts < m.ts)) last[m.chat] = m; });
    if (C.active && C.active[0] === 'd' && !last[C.active]) last[C.active] = { ts: Date.now(), text: '' };
    const ents = Object.entries(last).sort((a, b) => b[1].ts - a[1].ts);
    ents.forEach(([id, m]) => {
      const [a, b] = id.slice(2).split('_'), o = db.get('users', a === me.id ? b : a);
      h.push(item(id, ui.avatar(o, 34), nm(o), o && DM.isBanned(o) ? blockedTxt() : (m.del ? '…' : esc(m.text.slice(0, 30))), unread(id)));
    });
    if (!ents.length) h.push(`<div class="muted pad">${L('Keine Chats – suche einen @benutzernamen', 'No chats – search a @username')}</div>`);
    h.push(`<div class="sec">${L('Freunde', 'Friends')}</div>`);
    const fr = me.friends.map(id => db.get('users', id)).filter(Boolean);
    fr.forEach(u => h.push(`<div class="it" data-dm="${u.id}">${ui.avatar(u, 34)}<div class="tx"><b>${DM.isBanned(u) ? '@' + esc(u.username) : esc(u.displayName)}</b><small>${DM.isBanned(u) ? blockedTxt() : (ST[u.status] || '') + ' · @' + esc(u.username)}</small></div></div>`));
    if (!fr.length) h.push(`<div class="muted pad">${L('Noch keine Freunde', 'No friends yet')}</div>`);
    $('sideList').innerHTML = h.join('');
  }

  let lastHtml = '';
  function renderChat(force) {
    const id = C.active, inf = C.info(id), me = DM.me; if (!inf) return;
    $('chead').innerHTML = `<button class="ib back" id="bBack">←</button>${inf.type === 'g' ? ui.avatar({ displayName: inf.name, avatar: inf.avatar }, 38) : `<span class="ico">${inf.type === 'd' ? '' : inf.icon}</span>${inf.type === 'd' ? ui.avatar(inf.other, 38) : ''}`}
      <div class="ht"><b>${esc(inf.name)}</b><small>${esc(inf.sub)}</small></div>${inf.type === 'g' && inf.mem ? `<button class="ib" id="bGset" title="${L('Gruppen-Einstellungen', 'Group settings')}">⚙</button>` : ''}`;
    $('bBack').onclick = () => $('main').classList.remove('has-chat');
    if ($('bGset')) $('bGset').onclick = () => C.groupSettings(inf.g.id);
    const inp = $('msgIn'); inp.disabled = !inf.canWrite;
    inp.placeholder = inf.canWrite ? L('Nachricht schreiben …', 'Write a message …') : L('Nur Leserechte', 'Read-only');
    const list = inf.canRead ? msgsOf(id) : [];
    const pin = list.find(m => m.pinned && !m.del);
    $('pinned').innerHTML = pin ? `<div class="pinbar">📌 <b>${nm(db.get('users', pin.from))}:</b> <span>${esc(pin.text.slice(0, 160))}</span></div>` : '';
    let html = '';
    if (inf.locked) html += `<div class="empty">🔒 ${inf.own || isAdmin() ? `${L('Gruppe gesperrt bis', 'Group locked until')} ${ui.fmt(inf.g.ban.until)} – ${L('Grund', 'Reason')}: ${esc(inf.g.ban.reason)}` : L('Diese Gruppe wurde gesperrt', 'This group was blocked')}</div>`;
    html += list.map(m => {
      const mine = m.from === me.id, s = db.get('users', m.from); let body;
      if (m.del) body = (isAdmin() || mine) ? `<i class="del">🚫 ${L('Nachricht entfernt', 'Message removed')} – ${L('Grund', 'Reason')}: ${esc(m.del.reason)}</i>` + (isAdmin() ? `<div class="orig">${esc(m.text)}</div>` : '') : `<i class="del">${blockedTxt()}</i>`;
      else body = esc(m.text).replace(/\n/g, '<br>');
      return `<div class="msg ${mine ? 'mine' : ''}" data-id="${m.id}"><span class="who" data-u="${m.from}">${nm(s)}${DM.isBanned(s) ? ` <em>(${blockedTxt()})</em>` : ''}</span>${m.pinned && !m.del ? ' 📌' : ''}<div>${body}</div><small>${ui.fmt(m.ts)}</small></div>`;
    }).join('');
    if (!list.length && !inf.locked) html += `<div class="empty">${L('Noch keine Nachrichten', 'No messages yet')}</div>`;
    if (visible()) markRead(id);
    const box = $('msgs'), sig = id + '|' + html;
    if (sig === lastHtml && !force) return; lastHtml = sig;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 90, top = box.scrollTop;
    box.innerHTML = html;
    box.scrollTop = (near || force) ? box.scrollHeight : top;
  }

  // Lange drücken → Kontextmenü
  function wireMsgs() {
    const box = $('msgs'); let lp, sx, sy;
    const start = e => {
      if (e.button > 0) return;
      const el = e.target.closest('.msg[data-id]'); if (!el || e.target.closest('.who')) return;
      const p = e.touches ? e.touches[0] : e; sx = p.clientX; sy = p.clientY;
      clearTimeout(lp); lp = setTimeout(() => ctxMenu(el.dataset.id, sx, sy), 550);
    };
    const stop = () => clearTimeout(lp);
    box.addEventListener('mousedown', start); box.addEventListener('touchstart', start, { passive: true });
    ['mouseup', 'mouseleave', 'touchend', 'touchcancel', 'touchmove'].forEach(ev => box.addEventListener(ev, stop));
    box.addEventListener('contextmenu', e => { e.preventDefault(); const el = e.target.closest('.msg[data-id]'); if (el) { stop(); ctxMenu(el.dataset.id, e.clientX, e.clientY); } });
    box.addEventListener('click', e => { const w = e.target.closest('.who'); if (w) C.userCard(w.dataset.u); });
    if (!C.ctxWired) {
      C.ctxWired = true;
      ['mousedown', 'touchstart'].forEach(ev => document.addEventListener(ev, e => { if (!e.target.closest('#ctx')) closeCtx(); }, true));
    }
  }
  const closeCtx = () => { const o = $('ctx'); if (o) o.remove(); };
  function ctxMenu(id, x, y) {
    closeCtx();
    const m = db.get('messages', id); if (!m) return; const inf = C.info(m.chat); if (!inf) return;
    const items = [];
    if (inf.canPin && !m.del) items.push([m.pinned ? L('📌 Lösen', '📌 Unpin') : L('📌 Anpinnen', '📌 Pin'), () => pin(m)]);
    if (m.from === DM.uid || (inf.type === 'g' && inf.own) || isAdmin()) items.push([L('🗑 Löschen', '🗑 Delete'), () => del(m, inf)]);
    if (!items.length) return;
    const el = document.createElement('div'); el.id = 'ctx'; el.className = 'ctx'; const t0 = Date.now();
    items.forEach(([l, f]) => { const b = document.createElement('button'); b.textContent = l; b.onclick = () => { if (Date.now() - t0 < 350) return; closeCtx(); f(); }; el.append(b); });
    document.body.append(el);
    el.style.left = Math.max(6, Math.min(x, innerWidth - el.offsetWidth - 6)) + 'px';
    el.style.top = Math.max(6, Math.min(y, innerHeight - el.offsetHeight - 6)) + 'px';
  }
  async function pin(m) {
    for (const o of db.all('messages').filter(o => o.chat === m.chat && o.pinned && o.id !== m.id)) await db.update('messages', o.id, { pinned: false });
    await db.update('messages', m.id, { pinned: !m.pinned });
  }
  C.adminDelete = async m => {
    const r = await ui.reason(L('Nachricht löschen', 'Delete message')); if (!r) return;
    await db.update('messages', m.id, { del: { by: DM.uid, reason: r.reason, ts: Date.now() }, pinned: false });
  };
  async function del(m, inf) {
    if (isAdmin() && m.from !== DM.uid) return C.adminDelete(m);
    if (await ui.confirm(L('Nachricht löschen?', 'Delete message?'))) await db.del('messages', m.id);
  }

  let lastSend = 0;
  async function send(e) {
    e.preventDefault();
    const inp = $('msgIn'), text = inp.value.trim(); if (!text) return;
    const inf = C.info(C.active); if (!inf || !inf.canWrite) return ui.toast(L('Keine Schreibrechte', 'No write permission'));
    const now = Date.now();
    if (now - lastSend < 1000) return ui.toast(L('Anti-Spam: max. 1 Nachricht pro Sekunde', 'Anti-spam: max. 1 message per second'));
    if (inf.type === 'd' && (inf.other.blocked.includes(DM.uid) || DM.me.blocked.includes(inf.other.id))) return ui.toast(L('Nachricht nicht zustellbar (blockiert)', 'Cannot deliver (blocked)'));
    lastSend = now; inp.value = '';
    const id = DM.rid(); C.seen.add(id);
    await db.set('messages', id, { chat: C.active, from: DM.uid, text: text.slice(0, 2000), ts: now, pinned: false, del: null });
    $('msgs').scrollTop = $('msgs').scrollHeight;
  }

  // Nutzerkarte: Freund / Blockieren / Nachricht
  C.userCard = uid => ui.open({
    title: L('Profil', 'Profile'),
    mount: body => {
      const draw = () => {
        const u = db.get('users', uid), me = DM.me;
        if (!u) { body.innerHTML = `<p>${L('Nutzer nicht gefunden', 'User not found')}</p>`; return; }
        const self = u.id === me.id, f = me.friends.includes(uid), b = me.blocked.includes(uid);
        if (DM.isBanned(u)) { body.innerHTML = `<div class="ucard">${ui.avatar({ displayName: '?' }, 64)}<h4>${u.username ? '@' + esc(u.username) + ' ' : ''}${blockedTxt()}</h4>${isAdmin() || self ? `<div class="reason">${L('Grund', 'Reason')}: ${esc(u.ban.reason)}</div>` : ''}</div>`; return; }
        body.innerHTML = `<div class="ucard">${ui.avatar(u, 64)}<h4>${esc(u.displayName)} ${u.role === 'admin' ? '<span class="tag">Admin</span>' : ''}</h4><div class="muted">${u.username ? '@' + esc(u.username) : ''}</div><div>${ST[u.status] || ''}</div><p>${esc(u.bio) || '<span class="muted">—</span>'}</p></div>
        ${self ? '' : `<div class="row">${b ? '' : `<button class="btn primary" id="ucMsg">💬 ${L('Nachricht', 'Message')}</button>`}<button class="btn" id="ucFr">${f ? L('Freund entfernen', 'Remove friend') : L('Zu Freunden hinzufügen', 'Add to friends')}</button><button class="btn danger" id="ucBl">${b ? L('Entsperren', 'Unblock') : L('Blockieren', 'Block')}</button></div>`}`;
        if (self) return;
        if ($('ucMsg')) $('ucMsg').onclick = () => { body.closest('.overlay').remove(); C.openDM(uid); };
        $('ucFr').onclick = async () => { await db.update('users', me.id, { friends: f ? me.friends.filter(x => x !== uid) : [...me.friends, uid] }); draw(); };
        $('ucBl').onclick = async () => { await db.update('users', me.id, { blocked: b ? me.blocked.filter(x => x !== uid) : [...me.blocked, uid], friends: b ? me.friends : me.friends.filter(x => x !== uid) }); draw(); };
      };
      draw();
    }
  });

  C.newGroup = async () => {
    const r = await ui.open({
      title: L('Neue Gruppe', 'New group'),
      html: `<label>${L('Gruppenname', 'Group name')}<input name="n" maxlength="30"></label><label>@${L('gruppenname', 'groupname')}<input name="h" maxlength="20"></label><p class="muted">${L('Privat: Nur von dir hinzugefügte @user sehen die Gruppe.', 'Private: only users you add can see this group.')}</p>`,
      actions: [cancelBtn(), {
        id: 'ok', label: L('Erstellen', 'Create'), cls: 'primary', validate: v => {
          if (v.n.trim().length < 2) return L('Gruppenname fehlt', 'Group name required');
          const h = norm(v.h); if (!HRE.test(h)) return L('@gruppenname: 3-20 Zeichen (a-z, 0-9, _)', '@groupname: 3-20 chars (a-z, 0-9, _)');
          if (db.all('groups').some(g => g.handle === h)) return L('@gruppenname vergeben', '@groupname taken');
        }
      }]
    });
    if (!r || r.action !== 'ok') return;
    const id = DM.rid();
    await db.set('groups', id, { name: r.values.n.trim(), handle: norm(r.values.h), avatar: '', owner: DM.uid, members: [DM.uid], tab: C.tab, perms: { write: 'all', add: 'owner' }, ban: null, created: Date.now() });
    C.open('g:' + id);
  };

  C.groupSettings = gid => ui.open({
    title: L('Gruppen-Einstellungen', 'Group settings'), wide: true,
    actions: [{ id: 'c', label: L('Schließen', 'Close'), cls: 'primary' }],
    mount: (body, close, err) => {
      const draw = () => {
        const g = db.get('groups', gid); if (!g) { close(); return; }
        const me = DM.me, own = g.owner === me.id, canAdd = own || g.perms.add === 'members';
        const sel = (a, b) => a === b ? 'selected' : '';
        body.innerHTML = `
        ${own ? `<div class="blk"><label>${L('Name', 'Name')}<input id="gsN" value="${esc(g.name)}" maxlength="30"></label>
          <label>${L('Bild (URL/Base64)', 'Image (URL/Base64)')}<input id="gsA" value="${esc(g.avatar || '')}"></label><input type="file" id="gsF" accept="image/*">
          <label>${L('Wer darf schreiben?', 'Who can write?')}<select id="gsW"><option value="all" ${sel(g.perms.write, 'all')}>${L('Alle Mitglieder', 'All members')}</option><option value="owner" ${sel(g.perms.write, 'owner')}>${L('Nur Ersteller', 'Owner only')}</option></select></label>
          <label>${L('Wer darf Leute hinzufügen?', 'Who can add people?')}<select id="gsD"><option value="owner" ${sel(g.perms.add, 'owner')}>${L('Nur Ersteller', 'Owner only')}</option><option value="members" ${sel(g.perms.add, 'members')}>${L('Alle Mitglieder', 'All members')}</option></select></label>
          <button class="btn primary" id="gsS">${L('Speichern', 'Save')}</button></div>` : ''}
        ${canAdd ? `<div class="blk"><label>${L('Mitglied hinzufügen', 'Add member')}<div class="inl"><input id="gsU" placeholder="@${L('benutzername', 'username')}"><button class="btn" id="gsAdd">＋</button></div></label></div>` : ''}
        <div class="blk"><b>${L('Mitglieder', 'Members')} (${g.members.length})</b>${g.members.map(id => { const u = db.get('users', id); return `<div class="mrow">${ui.avatar(u, 28)}<span>${nm(u)} <small class="muted">${u && u.username ? '@' + esc(u.username) : ''}${id === g.owner ? ' · ' + L('Ersteller', 'Owner') : ''}</small></span>${own && id !== me.id ? `<button class="btn sm danger" data-rm="${id}">✕</button>` : ''}</div>`; }).join('')}</div>
        <button class="btn danger" id="gsL">${L('Gruppe verlassen', 'Leave group')}</button>`;
        const $b = s => body.querySelector(s); err.textContent = '';
        if (own) {
          $b('#gsF').onchange = e => e.target.files[0] && ui.pickImage(e.target.files[0], d => { $b('#gsA').value = d; });
          $b('#gsS').onclick = async () => {
            const n = $b('#gsN').value.trim(), a = $b('#gsA').value.trim();
            if (n.length < 2) { err.textContent = L('Name zu kurz', 'Name too short'); return; }
            if (a && !/^(https?:|data:image\/)/.test(a)) { err.textContent = L('Ungültiges Bild', 'Invalid image'); return; }
            await db.update('groups', gid, { name: n, avatar: a, perms: { write: $b('#gsW').value, add: $b('#gsD').value } });
            ui.toast('✓'); draw();
          };
        }
        if (canAdd) $b('#gsAdd').onclick = async () => {
          const u = db.all('users').find(x => x.username === norm($b('#gsU').value));
          if (!u) { err.textContent = L('Nutzer nicht gefunden', 'User not found'); return; }
          if (g.members.includes(u.id)) { err.textContent = L('Bereits Mitglied', 'Already a member'); return; }
          await db.update('groups', gid, { members: [...g.members, u.id] }); draw();
        };
        body.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await db.update('groups', gid, { members: g.members.filter(x => x !== b.dataset.rm) }); draw(); });
        $b('#gsL').onclick = async () => {
          if (!await ui.confirm(L('Gruppe wirklich verlassen?', 'Really leave this group?'))) return;
          const mem = g.members.filter(x => x !== me.id);
          if (!mem.length) { for (const m of db.all('messages').filter(m => m.chat === 'g:' + gid)) await db.del('messages', m.id); await db.del('groups', gid); }
          else await db.update('groups', gid, { members: mem, owner: own ? mem[0] : g.owner });
          close();
        };
      };
      draw();
    }
  });
})();
