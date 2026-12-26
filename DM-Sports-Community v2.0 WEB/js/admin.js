/* ===== Admin-Spezial-Menü (nur Admins) ===== */
(function () {
  const L = DM.L, esc = DM.esc, ui = DM.ui, db = DM.db, $ = id => document.getElementById(id);
  const A = DM.admin = {};
  let root = null, tab = 'dashboard', q = '';
  const open = new Set();
  const DAY = 864e5;
  const blocked = () => L('wurde gesperrt', 'was blocked');

  A.isOpen = () => !!root;
  A.close = () => { if (root) root.remove(); root = null; };
  A.open = () => {
    if (!DM.me || DM.me.role !== 'admin' || root) return;
    root = document.createElement('div'); root.className = 'admin'; document.body.append(root);
    root.innerHTML = `<div class="adm-box"><div class="adm-head"><h2>🛡 Admin</h2>
      <div class="seg"><button data-t="dashboard">${L('Dashboard', 'Dashboard')}</button><button data-t="groups">${L('Gruppen', 'Groups')}</button><button data-t="users">${L('Personen', 'People')}</button><button data-t="channels">${L('Kanäle', 'Channels')}</button><button data-t="reports">${L('Meldungen', 'Reports')} <span class="report-count"></span></button><button data-t="feedback">${L('Feedback / Tickets', 'Feedback / Tickets')} <span class="fb-count"></span></button><button data-t="watermark">${L('Wasserzeichen-Prüfung', 'Watermark review')} <span class="wm-count"></span></button></div>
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
    if (DM.watermark) DM.watermark.query = q;
    const count = (DM.feedback ? DM.feedback.openCount() : 0) + (DM.social ? DM.social.openReportCount() : 0);
    const fb = root.querySelector('[data-t="feedback"]');
    if (fb) { fb.classList.toggle('attention', count > 0); fb.querySelector('.fb-count').textContent = count ? `(${count})` : ''; }
    const reports = DM.social ? DM.social.openReportCount() : 0, rb = root.querySelector('[data-t="reports"]');
    if (rb) { rb.classList.toggle('attention', reports > 0); rb.querySelector('.report-count').textContent = reports ? `(${reports})` : ''; }
    const wmCount = DM.watermark ? DM.watermark.pendingCount() : 0, wb = root.querySelector('[data-t="watermark"]');
    if (wb) { wb.classList.toggle('attention', wmCount > 0); wb.querySelector('.wm-count').textContent = wmCount ? `(${wmCount})` : ''; }
    $('adList').innerHTML = tab === 'dashboard' ? dashboardHtml() : tab === 'groups' ? groupsHtml() : tab === 'users' ? usersHtml() : tab === 'channels' ? channelsHtml() : tab === 'reports' ? (DM.social ? DM.social.adminReportsHtml() : '') : tab === 'watermark' ? (DM.watermark ? DM.watermark.adminHtml() : '') : feedbackHtml();
  };

  function dashboardHtml() {
    const us = db.all('users'), online = us.filter(u => u.status === 'online' && !DM.isBanned(u)).length;
    const reports = (DM.feedback ? DM.feedback.openCount() : 0) + (DM.social ? DM.social.openReportCount() : 0) + (DM.watermark ? DM.watermark.pendingCount() : 0);
    return `<div class="stats-grid dashboard-stats"><div><b>${us.length}</b><small>${L('Registrierte User', 'Registered users')}</small></div><div><b>${online}</b><small>${L('Online', 'Online')}</small></div><div><b>${db.all('messages').length}</b><small>${L('Nachrichten', 'Messages')}</small></div><div><b>${db.all('channels').length}</b><small>${L('DM-Kanäle', 'DM channels')}</small></div><div class="${reports ? 'attention' : ''}"><b>${reports}</b><small>${L('Offene Meldungen / Tickets', 'Open reports / tickets')}</small></div></div>`;
  }
  function channelsHtml() {
    const cs = db.all('channels').filter(c => !q || `${c.name} ${c.handle} ${c.description}`.toLowerCase().includes(q.toLowerCase()));
    if (!cs.length) return `<div class="empty">${L('Keine Kanäle', 'No channels')}</div>`;
    return cs.map(c => `<article class="row-card"><div class="rc-main"><b>${esc(c.name)}</b> @${esc(c.handle)} ${c.ban ? `<span class="tag red">🔒 ${L('Gesperrt', 'Blocked')}</span>` : ''}<p>${esc(c.description)}</p><small>${db.all('channelFollows').filter(f => f.channel === c.id).length} ${L('Abonnenten', 'subscribers')} · ${(c.admins || []).length} ${L('Kanal-Admins', 'channel admins')} · ${L('Ersteller', 'Owner')}: ${esc(db.get('users', c.owner)?.displayName || '?')}</small></div><div class="rc-act">${c.ban ? `<button class="btn sm" data-a="cunlock" data-id="${esc(c.id)}">${L('Entsperren', 'Unblock')}</button>` : `<button class="btn sm danger" data-a="cblock" data-id="${esc(c.id)}">${L('Sperren', 'Block')}</button>`}<button class="btn sm danger" data-a="cdelete" data-id="${esc(c.id)}">${L('Löschen', 'Delete')}</button></div></article>`).join('');
  }

  function feedbackHtml() {
    const tickets = db.all('feedback').filter(t => !q || `${t.category} ${t.displayName} ${t.username || ''} ${t.text}`.toLowerCase().includes(q)).sort((a, b) => b.created - a.created);
    if (!tickets.length) return `<div class="empty">${L('Keine Tickets', 'No tickets')}</div>`;
    return tickets.map(t => `<article class="row-card ticket-card ${t.status === 'done' ? 'ticket-done' : 'ticket-open'}"><div class="rc-main"><div class="ticket-meta"><b>${esc(t.category)}</b><span class="tag ${t.status === 'done' ? '' : 'red'}">${t.status === 'done' ? L('Erledigt', 'Done') : L('Offen', 'Open')}</span><small>${ui.fmt(t.created)} · ${esc(t.displayName || '')}${t.username ? ' · @' + esc(t.username) : ''}</small></div><p>${esc(t.text)}</p>${t.reply ? `<div class="fb-reply"><b>${L('Antwort', 'Reply')} · ${ui.fmt(t.replyAt)}</b><p>${esc(t.reply)}</p></div>` : ''}</div><div class="rc-act"><button class="btn sm primary" data-a="fanswer" data-id="${esc(t.id)}">${L('Antworten', 'Reply')}</button>${t.status === 'done' ? '' : `<button class="btn sm" data-a="fdone" data-id="${esc(t.id)}">${L('Erledigt markieren', 'Mark done')}</button>`}<button class="btn sm danger" data-a="fdel" data-id="${esc(t.id)}">${L('Löschen', 'Delete')}</button></div></article>`).join('');
  }

  const chatLabel = c => {
    if (c[0] === 'g') { const g = db.get('groups', c.slice(2)); return L('Gruppe', 'Group') + ' ' + (g ? esc(g.name) : '?'); }
    if (c[0] === 'c') { const t = db.get('tabs', c.slice(2)); return 'Community ' + (t ? esc(t.name) : '?'); }
    return 'DM';
  };
  const mList = arr => `<div class="mlist">${arr.sort((a, b) => b.ts - a.ts).slice(0, 100).map(m => {
    const s = db.get('users', m.from);
    return `<div class="mi"><div><span class="muted">${ui.fmt(m.ts)} · ${chatLabel(m.chat)} · ${s ? esc(s.displayName) : '[deleted]'}</span><div>${m.del ? `<i>🚫 ${L('Entfernt', 'Removed')} (${esc(m.del.reason)})</i> ` : ''}${esc(m.text || (m.poll ? m.poll.question : m.image ? L('Bild', 'Image') : ''))}</div></div>${m.del ? '' : `<button class="btn sm danger" data-a="mdel" data-id="${m.id}">${L('Löschen', 'Delete')}</button>`}</div>`;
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
      const gs = db.all('groups').filter(g => g.members.includes(u.id)), bn = DM.isBanned(u), isA = u.role === 'admin', self = u.id === DM.uid, muted = u.mute && u.mute.until > Date.now();
      return `<div class="row-card"><div class="rc-main">${ui.avatar(u, 30)} <b>${esc(u.displayName)}</b> <span class="muted">${isA ? 'Admin' : '@' + esc(u.username)}</span> ${bn ? `<span class="tag red">⛔ ${L('gebannt bis', 'banned until')} ${ui.fmt(u.ban.until)}</span>` : ''}${u.canChangeUsername ? `<span class="tag">${L('Username freigegeben', 'username unlocked')}</span>` : ''}
        <span class="tag role-${esc(u.role || 'user')}">${esc(u.role || 'user')}</span>${muted ? `<span class="tag red">${L('Stumm bis', 'Muted until')} ${ui.fmt(u.mute.until)}</span>` : ''}<div class="muted">${L('Gruppen', 'Groups')}: ${gs.length ? gs.map(g => `${esc(g.name)} (@${esc(g.handle)})${DM.isBanned(g) ? ' 🔒' : ''}`).join(', ') : '—'}</div>
        ${bn ? `<div class="reason">${L('Grund', 'Reason')}: ${esc(u.ban.reason)}</div>` : ''}</div>
        <div class="rc-act"><button class="btn sm" data-a="umsgs" data-id="${u.id}">💬 ${L('Nachrichten', 'Messages')}</button>
        ${self ? '' : `${isA ? '' : `<button class="btn sm" data-a="urole" data-id="${u.id}">${L('Rolle', 'Role')}</button><button class="btn sm" data-a="uwarn" data-id="${u.id}">${L('Verwarnen', 'Warn')}</button>${muted ? `<button class="btn sm" data-a="uunmute" data-id="${u.id}">${L('Stummschaltung aufheben', 'Unmute')}</button>` : `<button class="btn sm" data-a="umute" data-id="${u.id}">${L('Stummschalten', 'Mute')}</button>`}`}${bn ? `<button class="btn sm" data-a="uunban" data-id="${u.id}">${L('Entbannen', 'Unban')}</button>` : `<button class="btn sm" data-a="uban" data-id="${u.id}">⛔ ${L('Bannen', 'Ban')}</button>`}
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
    async mdel(id) { const m = db.get('messages', id); if (m) await DM.chat.adminDelete(m); },
    fanswer(id) { if (DM.feedback) DM.feedback.answer(id); },
    wmreview(id) { if (DM.watermark) DM.watermark.review(id); },
    async fdone(id) { await db.update('feedback', id, { status: 'done' }); },
    async fdel(id) { if (await ui.confirm(L('Ticket endgültig löschen?', 'Delete ticket permanently?'))) await db.del('feedback', id); },
    async urole(id) {
      const u = db.get('users', id); if (!u || u.role === 'admin') return;
      const roles = [['user','User'],['moderator','Moderator'],['vip','VIP'],['beta','Beta-Tester'],['admin','Admin']];
      const r = await ui.open({ title: L('Rolle vergeben', 'Assign role'), html: `<label>${L('Rolle', 'Role')}<select name="role">${roles.map(([v,n])=>`<option value="${v}" ${(u.role||'user')===v?'selected':''}>${n}</option>`).join('')}</select></label>`, actions: [{id:'x',label:L('Abbrechen','Cancel')},{id:'save',label:L('Speichern','Save'),cls:'primary'}] });
      if (r && r.action === 'save') await db.update('users', id, { role: r.values.role });
    },
    async umute(id) { const r = await ui.reason(L('User stummschalten', 'Mute user'), true); if (!r) return; await db.update('users', id, { mute: { until: Date.now() + r.days * DAY, reason: r.reason, by: DM.uid } }); },
    async uunmute(id) { await db.update('users', id, { mute: null }); },
    async uwarn(id) { const u = db.get('users', id), r = await ui.reason(L('User verwarnen: ', 'Warn user: ') + u.displayName); if (!r) return; await db.update('users', id, { warnings: [...(u.warnings || []), { reason: r.reason, by: DM.uid, ts: Date.now() }] }); },
    async cblock(id) { if (DM.social) await DM.social.adminBlock(id, true); },
    async cunlock(id) { if (DM.social) await DM.social.adminBlock(id, false); },
    async cdelete(id) { if (DM.social) await DM.social.adminDelete(id); },
    async rresolve(id) { await db.update('channelReports', id, { status: 'done' }); },
    async ranswer(id) { if (DM.social) await DM.social.answerReport(id); },
    async rblock(id) { const r = db.get('channelReports', id); if (r && DM.social) await DM.social.adminBlock(r.channel, true); await db.update('channelReports', id, { status: 'done' }); },
    async rdelete(id) { const r = db.get('channelReports', id); if (r && DM.social && await DM.social.adminDelete(r.channel)) await db.update('channelReports', id, { status: 'done' }); }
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
