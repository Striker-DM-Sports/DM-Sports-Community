/* ===== Admin-Spezial-Menü (nur Admins) ===== */
(function () {
  const L = DM.L, esc = DM.esc, ui = DM.ui, db = DM.db, $ = id => document.getElementById(id);
  const A = DM.admin = {};
  let root = null, tab = 'groups', q = '';
  const open = new Set();
  const DAY = 864e5;
  const blocked = () => L('wurde gesperrt', 'was blocked');

  A.isOpen = () => !!root;
  A.close = () => { if (root) root.remove(); root = null; };
  A.open = () => {
    if (!DM.me || DM.me.role !== 'admin' || root) return;
    root = document.createElement('div'); root.className = 'admin'; document.body.append(root);
    root.innerHTML = `<div class="adm-box"><div class="adm-head"><h2>🛡 Admin</h2>
      <div class="seg"><button data-t="groups">${L('Gruppen', 'Groups')}</button><button data-t="users">${L('Personen', 'People')}</button></div>
      <input id="adQ" placeholder="${L('Suchen …', 'Search …')}"><button class="btn sm" id="adCode">🔑 ${L('Code erzeugen', 'Generate code')}</button><button class="ib" id="adX">✕</button></div>
      <div id="adList" class="adm-list"></div></div>`;
    $('adX').onclick = A.close;
    $('adQ').oninput = e => { q = e.target.value.toLowerCase(); A.render(); };
    root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; A.render(); });
    $('adCode').onclick = codeDialog;
    $('adList').onclick = e => { const b = e.target.closest('[data-a]'); if (b && acts[b.dataset.a]) acts[b.dataset.a](b.dataset.id); };
    A.render();
  };

  A.render = () => {
    if (!root) return;
    root.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    $('adList').innerHTML = tab === 'groups' ? groupsHtml() : usersHtml();
  };

  const chatLabel = c => {
    if (c[0] === 'g') { const g = db.get('groups', c.slice(2)); return L('Gruppe', 'Group') + ' ' + (g ? esc(g.name) : '?'); }
    if (c[0] === 'c') { const t = db.get('tabs', c.slice(2)); return 'Community ' + (t ? esc(t.name) : '?'); }
    return 'DM';
  };
  const mList = arr => `<div class="mlist">${arr.sort((a, b) => b.ts - a.ts).slice(0, 100).map(m => {
    const s = db.get('users', m.from);
    return `<div class="mi"><div><span class="muted">${ui.fmt(m.ts)} · ${chatLabel(m.chat)} · ${s ? esc(s.displayName) : '[deleted]'}</span><div>${m.del ? `<i>🚫 ${L('Entfernt', 'Removed')} (${esc(m.del.reason)})</i> ` : ''}${esc(m.text)}</div></div>${m.del ? '' : `<button class="btn sm danger" data-a="mdel" data-id="${m.id}">${L('Löschen', 'Delete')}</button>`}</div>`;
  }).join('') || `<div class="muted">${L('Keine Nachrichten', 'No messages')}</div>`}</div>`;

  function groupsHtml() {
    const gs = db.all('groups').filter(g => !q || (g.name + g.handle).toLowerCase().includes(q)).sort((a, b) => b.created - a.created);
    if (!gs.length) return `<div class="empty">${L('Keine Gruppen', 'No groups')}</div>`;
    return gs.map(g => {
      const o = db.get('users', g.owner), lk = DM.isBanned(g), tb = db.get('tabs', g.tab);
      return `<div class="row-card"><div class="rc-main"><b>${esc(g.name)}</b> <span class="muted">@${esc(g.handle)}</span> ${lk ? `<span class="tag red">🔒 ${L('gesperrt bis', 'locked until')} ${ui.fmt(g.ban.until)}</span>` : ''}
        <div class="muted">${L('Ersteller', 'Owner')}: ${o ? esc(o.displayName) : '[deleted]'} · ${L('Reiter', 'Tab')}: ${tb ? esc(tb.name) : '?'} · ${L('Mitglieder', 'Members')}: ${g.members.map(id => { const u = db.get('users', id); return u ? esc(u.displayName) : '[deleted]'; }).join(', ')}</div>
        ${lk ? `<div class="reason">${L('Grund', 'Reason')}: ${esc(g.ban.reason)}</div>` : ''}</div>
        <div class="rc-act"><button class="btn sm" data-a="gmsgs" data-id="${g.id}">💬 ${L('Nachrichten', 'Messages')}</button>
        ${lk ? `<button class="btn sm" data-a="gunban" data-id="${g.id}">${L('Entsperren', 'Unlock')}</button>` : `<button class="btn sm" data-a="gban" data-id="${g.id}">🔒 ${L('Sperren', 'Lock')}</button>`}
        <button class="btn sm danger" data-a="gdel" data-id="${g.id}">🗑 ${L('Löschen', 'Delete')}</button></div></div>
        ${open.has('g' + g.id) ? mList(db.all('messages').filter(m => m.chat === 'g:' + g.id)) : ''}`;
    }).join('');
  }

  function usersHtml() {
    const us = db.all('users').filter(u => !q || (u.displayName + (u.username || '')).toLowerCase().includes(q)).sort((a, b) => a.displayName.localeCompare(b.displayName));
    if (!us.length) return `<div class="empty">${L('Keine Personen', 'No people')}</div>`;
    return us.map(u => {
      const gs = db.all('groups').filter(g => g.members.includes(u.id)), bn = DM.isBanned(u), isA = u.role === 'admin', self = u.id === DM.uid;
      return `<div class="row-card"><div class="rc-main">${ui.avatar(u, 30)} <b>${esc(u.displayName)}</b> <span class="muted">${isA ? 'Admin' : '@' + esc(u.username)}</span> ${bn ? `<span class="tag red">⛔ ${L('gebannt bis', 'banned until')} ${ui.fmt(u.ban.until)}</span>` : ''}${u.canChangeUsername ? `<span class="tag">${L('Username freigegeben', 'username unlocked')}</span>` : ''}
        <div class="muted">${L('Gruppen', 'Groups')}: ${gs.length ? gs.map(g => `${esc(g.name)} (@${esc(g.handle)})${DM.isBanned(g) ? ' 🔒' : ''}`).join(', ') : '—'}</div>
        ${bn ? `<div class="reason">${L('Grund', 'Reason')}: ${esc(u.ban.reason)}</div>` : ''}</div>
        <div class="rc-act"><button class="btn sm" data-a="umsgs" data-id="${u.id}">💬 ${L('Nachrichten', 'Messages')}</button>
        ${isA || self ? '' : `${bn ? `<button class="btn sm" data-a="uunban" data-id="${u.id}">${L('Entbannen', 'Unban')}</button>` : `<button class="btn sm" data-a="uban" data-id="${u.id}">⛔ ${L('Bannen', 'Ban')}</button>`}
        ${u.canChangeUsername ? '' : `<button class="btn sm" data-a="uunlock" data-id="${u.id}">✎ ${L('Username-Sperre aufheben', 'Lift username lock')}</button>`}
        <button class="btn sm danger" data-a="udel" data-id="${u.id}">🗑 ${L('Konto löschen', 'Delete account')}</button>`}</div></div>
        ${open.has('u' + u.id) ? mList(db.all('messages').filter(m => m.from === u.id)) : ''}`;
    }).join('');
  }

  const delGroup = async (g, reason) => {
    for (const m of db.all('messages').filter(m => m.chat === 'g:' + g.id)) await db.del('messages', m.id);
    if (reason) await db.set('tombs', 'g_' + g.id, { type: 'group', name: g.name, owner: g.owner, members: g.members, reason, ts: Date.now() });
    await db.del('groups', g.id);
  };

  const acts = {
    gmsgs(id) { open.has('g' + id) ? open.delete('g' + id) : open.add('g' + id); A.render(); },
    umsgs(id) { open.has('u' + id) ? open.delete('u' + id) : open.add('u' + id); A.render(); },
    async gdel(id) {
      const g = db.get('groups', id), r = await ui.reason(L('Gruppe löschen: ', 'Delete group: ') + g.name); if (!r) return;
      await delGroup(g, r.reason);
    },
    async gban(id) {
      const g = db.get('groups', id), r = await ui.reason(L('Gruppe sperren: ', 'Lock group: ') + g.name, true); if (!r) return;
      await db.update('groups', id, { ban: { until: Date.now() + r.days * DAY, reason: r.reason, by: DM.uid, ts: Date.now() } });
    },
    gunban(id) { return db.update('groups', id, { ban: null }); },
    async uban(id) {
      const u = db.get('users', id), r = await ui.reason(L('User bannen: ', 'Ban user: ') + u.displayName, true); if (!r) return;
      await db.update('users', id, { ban: { until: Date.now() + r.days * DAY, reason: r.reason, by: DM.uid, ts: Date.now() } });
    },
    uunban(id) { return db.update('users', id, { ban: null }); },
    uunlock(id) { ui.toast(L('Username-Sperre aufgehoben', 'Username lock lifted')); return db.update('users', id, { canChangeUsername: true }); },
    async udel(id) {
      const u = db.get('users', id), r = await ui.reason(L('Konto löschen: ', 'Delete account: ') + u.displayName); if (!r) return;
      for (const g of db.all('groups').filter(g => g.members.includes(id))) {
        const mem = g.members.filter(x => x !== id);
        if (!mem.length) await delGroup(g); else await db.update('groups', g.id, { members: mem, owner: g.owner === id ? mem[0] : g.owner });
      }
      await db.set('tombs', id, { type: 'user', name: u.displayName, reason: r.reason, ts: Date.now() });
      await db.del('users', id); await db.del('codes', id);
    },
    async mdel(id) { const m = db.get('messages', id); if (m) await DM.chat.adminDelete(m); }
  };

  function codeDialog() {
    ui.open({
      title: L('Code erzeugen (30 Zeichen)', 'Generate code (30 chars)'),
      html: `<div class="row"><button class="btn primary" id="cgA">Admin-Code</button><button class="btn" id="cgU">${L('Benutzer-Code', 'User code')}</button></div><div id="cgOut"></div>`,
      actions: [{ id: 'c', label: L('Schließen', 'Close') }],
      mount: body => {
        const gen = async role => {
          const c = await DM.genCode(role);
          body.querySelector('#cgOut').innerHTML = `<div class="warn">${L('Nur jetzt sichtbar – sicher speichern!', 'Visible only now – store it safely!')}</div><input class="codebox" readonly value="${esc(c)}"><button class="btn sm" id="cgC">📋 ${L('Kopieren', 'Copy')}</button>`;
          body.querySelector('#cgC').onclick = () => ui.copy(c);
        };
        body.querySelector('#cgA').onclick = () => gen('admin'); body.querySelector('#cgU').onclick = () => gen('user');
      }
    });
  }
})();
