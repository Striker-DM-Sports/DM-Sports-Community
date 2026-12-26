/* ===== Chat: Reiter, Community, Gruppen, DMs, Freunde ===== */
(function () {
  const L = DM.L, esc = DM.esc, ui = DM.ui, db = DM.db, norm = DM.norm, HRE = DM.HRE, $ = id => document.getElementById(id);
  const C = DM.chat = { tab: localStorage.getItem('dm_tab') || 'striker27', area: localStorage.getItem('dm_area') || 'chat', active: null, seen: null, tombSeen: null, startT: 0 };
  const isAdmin = () => !!DM.me && DM.me.role === 'admin';
  const nm = u => u ? esc(u.displayName) : `<i>${L('[gelöscht]', '[deleted]')}</i>`;
  const dmId = (a, b) => 'd:' + [a, b].sort().join('_');
  const cancelBtn = () => ({ id: 'x', label: L('Abbrechen', 'Cancel') });
  const ST = { online: '🟢 Online', away: '🟡 ' + 'Away', dnd: '🔴 DND' };
  const blockedTxt = () => L('wurde gesperrt', 'was blocked');
  const rk = () => 'dm_read_' + DM.uid;
  const reads = () => { try { return JSON.parse(localStorage.getItem(rk()) || '{}'); } catch (e) { return {}; } };
  const sk = () => 'dm_chat_state_' + DM.uid;
  const chatState = () => { try { return Object.assign({ archived: [], hidden: [] }, JSON.parse(localStorage.getItem(sk()) || '{}')); } catch (e) { return { archived: [], hidden: [] }; } };
  const saveChatState = s => localStorage.setItem(sk(), JSON.stringify(s));
  C.setArchived = (id, value) => { const s = chatState(); s.archived = value ? [...new Set([...s.archived, id])] : s.archived.filter(x => x !== id); saveChatState(s); renderSide(); };
  C.hideDM = async id => { if (!await ui.confirm(L('Diesen Chat aus deiner Liste entfernen?', 'Remove this chat from your list?'))) return; const s = chatState(); s.hidden = [...new Set([...s.hidden, id])]; s.archived = s.archived.filter(x => x !== id); saveChatState(s); if (C.active === id) { C.active = 'c:' + C.tab; $('main').classList.remove('has-chat'); renderChat(true); } renderSide(); };
  const markRead = id => { const r = reads(); r[id] = Date.now(); localStorage.setItem(rk(), JSON.stringify(r)); };
  const unread = id => { const t = reads()[id] ?? DM.me.created; return db.all('messages').filter(m => m.chat === id && m.from !== DM.uid && m.ts > t && !m.del).length; };
  const visible = () => matchMedia('(min-width:761px)').matches || $('main').classList.contains('has-chat');
  const msgsOf = id => db.all('messages').filter(m => m.chat === id).sort((a, b) => a.ts - b.ts);

  // Chat-Infos & Rechte
  C.info = id => {
    const me = DM.me; if (!id || !me) return null;
    const selfMuted = !!(me.mute && me.mute.until > Date.now() && me.role !== 'admin');
    const t = id[0], k = id.slice(2);
    if (t === 'c') {
      const tb = db.get('tabs', k); if (!tb) return null;
      const role = DM.me.role || 'user';
      const muted = !!(DM.me.mute && DM.me.mute.until > Date.now() && role !== 'admin');
      const w = !muted && (role === 'admin' || (tb.write === 'mods' && role === 'moderator') || tb.write === 'all' || (tb.write === undefined && !!tb.sandbox));
      const rights = tb.write === 'all' || tb.sandbox ? L('Alle Mitglieder dürfen schreiben', 'All members can write') : tb.write === 'mods' ? L('Admins & Mods dürfen schreiben', 'Admins & Mods can write') : L('Nur Admins dürfen schreiben', 'Admins can write only');
      return { type: 'c', tab: tb, name: tb.name, icon: tb.icon || '💬', canRead: true, canWrite: w, canPin: w, sub: tb.description || rights };
    }
    if (t === 'g') {
      const g = db.get('groups', k); if (!g) return null;
      const mem = g.members.includes(me.id), own = g.owner === me.id, locked = DM.isBanned(g);
      if (!mem && !isAdmin()) return null;
      const w = !selfMuted && mem && !locked && (g.perms.write === 'all' || own);
      return { type: 'g', g, mem, own, locked, name: g.name, avatar: g.avatar, canRead: !locked || own || isAdmin(), canWrite: w, canPin: w, sub: `@${g.handle} · ${g.members.length} ${L('Mitglieder', 'members')}` };
    }
    if (t === 'd') {
      const [a, b] = k.split('_'); if (me.id !== a && me.id !== b) return null;
      const o = db.get('users', a === me.id ? b : a);
      return { type: 'd', other: o, name: o ? o.displayName : L('[gelöscht]', '[deleted]'), canRead: true, canWrite: !selfMuted && !!o && !DM.isBanned(o), canPin: true, sub: o ? (DM.isBanned(o) ? blockedTxt() : '@' + (o.username || 'admin')) : '' };
    }
    return null;
  };

  C.build = () => {
    DM.view = 'app';
    if (!C.seen) { C.seen = new Set(db.all('messages').map(m => m.id)); C.tombSeen = new Set(db.all('tombs').map(t => t.id)); C.startT = Date.now(); }
    if (!db.get('tabs', C.tab)) C.tab = 'striker27';
    C.active = 'c:' + C.tab;
    $('app').innerHTML = `
    <header class="top"><div class="brand"><span>DM <b>Sports</b></span></div><nav id="areaSwitcher" class="area-switcher"><button data-area="chat" title="Chats & Community">💬 <small>${L('Chats', 'Chats')}</small></button><button data-area="channels" title="DM-Kanäle">📢 <small>${L('Kanäle', 'Channels')}</small></button><button data-area="stories" title="Stories">⭕ <small>Stories</small></button></nav><nav id="tabs" class="tabs"></nav>
      <div class="tools"><button id="bTheme" class="ib" title="Theme">🎨</button>${isAdmin() ? '<button id="bAdmin" class="btn sm adm">🛡 Admin <span id="topFeedbackCount"></span></button>' : ''}
      <button id="bSet" class="ib" title="${L('Einstellungen', 'Settings')}">⚙</button><button id="bProf" class="ib prof" title="${L('Profil', 'Profile')}"></button><button id="bOut" class="ib" title="Logout">⏻</button></div></header>
    <div class="main info-collapsed" id="main">
      <aside class="side"><div class="search"><input id="q" placeholder="@${L('benutzername suchen', 'search username')}" autocomplete="off"><button id="qb" class="btn sm primary">🔎</button></div><div id="sideList"></div></aside><div id="sideResize" class="side-resize" title="${L('Ziehen zum Ändern der Breite', 'Drag to resize')}"></div>
      <section class="chat"><div class="chead" id="chead"></div><div id="officialBanner"></div><div id="pinned"></div><div class="msgs" id="msgs"></div>
        <div id="suggestBar" class="suggest-bar"></div><div class="writing-tools"><button type="button" data-format="**">B</button><button type="button" data-format="*"><i>I</i></button><button type="button" data-format="__"><u>U</u></button></div>
        <div id="replyBar" class="reply-bar" hidden></div><form class="composer" id="comp"><input id="imageIn" type="file" accept="image/*" hidden><button type="button" class="ib" id="bImage" title="${L('Bild senden', 'Send image')}">▧</button><button type="button" class="ib" id="bEmoji" title="Emoji">☺</button><button type="button" class="ib" id="bPoll" title="${L('Umfrage erstellen', 'Create poll')}">▤</button><textarea id="msgIn" rows="1" autocomplete="off" maxlength="2000" placeholder="${L('Nachricht schreiben …', 'Write a message …')}"></textarea><button class="btn primary" title="${L('Senden', 'Send')}">➤</button></form></section>
      <aside id="infoSide" class="info-side"></aside>
    </div><main id="socialWorkspace" class="social-workspace" hidden></main>`;
    $('bTheme').onclick = ui.cycleTheme; $('bSet').onclick = ui.settings; $('bProf').onclick = DM.auth.profile;
    $('bOut').onclick = () => { DM.auth.logout(); DM.auth.showStart(); };
    $('areaSwitcher').onclick = e => { const b = e.target.closest('[data-area]'); if (b) C.showArea(b.dataset.area); };
    if ($('bAdmin')) $('bAdmin').onclick = () => DM.admin.open();
    const search = () => {
      const h = norm($('q').value); if (!h) return;
      if (!HRE.test(h)) return ui.toast(L('Ungültiger @Benutzername. Erlaubt: a-z, A-Z, 0-9, _, -, . (3–20 Zeichen).', 'Invalid @username. Allowed: a-z, A-Z, 0-9, _, -, . (3–20 chars).'));
      const u = db.all('users').find(x => x.username === h);
      if (!u) return ui.toast(L('Nutzer nicht gefunden (exakter @benutzername nötig)', 'User not found (exact @username required)'));
      $('q').value = ''; C.userCard(u.id);
    };
    $('qb').onclick = search; $('q').addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
    $('comp').onsubmit = send;
    $('msgIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('comp').requestSubmit(); } });
    $('msgIn').addEventListener('input', () => { C.resizeComposer(); C.renderSuggestions(); });
    document.querySelector('.writing-tools').onclick = e => { const b = e.target.closest('[data-format]'); if (b) C.formatSelection(b.dataset.format); };
    $('bImage').onclick = () => { const inf = C.info(C.active); if (inf && inf.canWrite) $('imageIn').click(); else ui.toast(L('Keine Schreibrechte', 'No write permission')); };
    $('imageIn').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const image = await ui.compressImage(f); await sendImage(image); } catch (x) { ui.toast(x.message || String(x)); } };
    $('bEmoji').onclick = C.toggleEmojiPicker;
    $('bPoll').onclick = C.newPoll;
    $('chead').onclick = e => { if (e.target.closest('#bInfo')) $('main').classList.toggle('info-collapsed'); };
    $('sideList').onclick = e => {
      const a = e.target.closest('[data-act]'); if (a && a.dataset.act === 'newg') return C.newGroup();
      if (a && a.dataset.act === 'archive') { e.stopPropagation(); C.setArchived(a.dataset.id, true); return; }
      if (a && a.dataset.act === 'restore') { e.stopPropagation(); C.setArchived(a.dataset.id, false); return; }
      if (a && a.dataset.act === 'hide') { e.stopPropagation(); C.hideDM(a.dataset.id); return; }
      if (a && a.dataset.act === 'toggle-archive') { C.showArchive = !C.showArchive; renderSide(); return; }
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
    C.wireResize();
    C.renderSuggestions();
    C.update(true);
    C.showArea(C.area);
  };

  C.showArea = area => {
    C.area = ['chat', 'channels', 'stories'].includes(area) ? area : 'chat';
    localStorage.setItem('dm_area', C.area);
    $('main').hidden = C.area !== 'chat'; $('socialWorkspace').hidden = C.area === 'chat'; $('tabs').hidden = C.area !== 'chat';
    document.querySelectorAll('#areaSwitcher [data-area]').forEach(b => b.classList.toggle('on', b.dataset.area === C.area));
    if (C.area !== 'chat' && DM.social) DM.social.render(C.area);
    else if (C.area === 'chat') C.update(true);
  };

  C.wireResize = () => {
    const main = $('main'), grip = $('sideResize');
    const saved = Number(localStorage.getItem('dm_side_width')); if (saved) main.style.setProperty('--side-width', Math.max(220, Math.min(480, saved)) + 'px');
    let active = false;
    grip.onpointerdown = e => { if (main.classList.contains('sidebar-collapsed')) return; active = true; grip.setPointerCapture(e.pointerId); main.classList.add('side-resizing'); e.preventDefault(); };
    grip.onpointermove = e => { if (!active) return; const w = Math.max(220, Math.min(480, e.clientX)); main.style.setProperty('--side-width', w + 'px'); localStorage.setItem('dm_side_width', w); };
    const done = () => { active = false; main.classList.remove('side-resizing'); };
    grip.onpointerup = done; grip.onpointercancel = done;
  };

  C.resizeComposer = () => { const i = $('msgIn'); i.style.height = 'auto'; i.style.height = Math.min(140, Math.max(42, i.scrollHeight)) + 'px'; };
  C.renderSuggestions = () => {
    const box = $('suggestBar'), inp = $('msgIn'), inf = C.info(C.active);
    if (!box || !inf) return;
    const suggestions = [L('Hallo! Wie läuft dein Training?', 'Hey! How is your training going?'), L('Gutes Spiel! ⚽', 'Great game! ⚽'), L('Wer ist heute dabei?', 'Who is joining today?'), L('Danke für die Info!', 'Thanks for the info!')];
    box.innerHTML = DM.settings.suggestions && inf.canWrite && !inp.value ? suggestions.map(s => `<button type="button" class="suggest-chip">${esc(s)}</button>`).join('') : '';
    box.onclick = e => { const b = e.target.closest('.suggest-chip'); if (b) { inp.value = b.textContent; inp.focus(); C.resizeComposer(); C.renderSuggestions(); } };
  };
  C.formatSelection = marker => {
    const i = $('msgIn'), start = i.selectionStart, end = i.selectionEnd, selected = i.value.slice(start, end) || L('Text', 'text');
    i.value = i.value.slice(0, start) + marker + selected + marker + i.value.slice(end);
    i.focus(); i.setSelectionRange(start + marker.length, start + marker.length + selected.length); C.resizeComposer(); C.renderSuggestions();
  };
  C.toggleEmojiPicker = () => {
    const old = document.querySelector('.emoji-picker'); if (old) { old.remove(); return; }
    const p = document.createElement('div'); p.className = 'emoji-picker';
    p.innerHTML = ['😀','😃','😄','😁','😅','😂','🙂','😉','😍','🥰','😎','😭','😮','😡','👍','👎','👏','🙏','⚽','🏆','🔥','❤️','💙','🎉'].map(x => `<button type="button">${x}</button>`).join('');
    $('comp').append(p); p.onclick = e => { const b = e.target.closest('button'); if (!b) return; const i = $('msgIn'); i.setRangeText(b.textContent, i.selectionStart, i.selectionEnd, 'end'); i.focus(); C.resizeComposer(); C.renderSuggestions(); p.remove(); };
  };
  C.newPoll = async () => {
    const r = await ui.open({ title: L('Umfrage erstellen', 'Create poll'), html: `<label>${L('Frage', 'Question')}<input name="question" maxlength="180"></label><label>${L('Antwort 1', 'Option 1')}<input name="o1" maxlength="80"></label><label>${L('Antwort 2', 'Option 2')}<input name="o2" maxlength="80"></label><label>${L('Antwort 3 (optional)', 'Option 3 (optional)')}<input name="o3" maxlength="80"></label><label>${L('Antwort 4 (optional)', 'Option 4 (optional)')}<input name="o4" maxlength="80"></label>`, actions: [cancelBtn(), { id: 'ok', label: L('Erstellen', 'Create'), cls: 'primary', validate: v => !v.question.trim() || !v.o1.trim() || !v.o2.trim() ? L('Frage und mindestens zwei Antworten sind erforderlich.', 'A question and at least two options are required.') : '' }] });
    if (!r || r.action !== 'ok') return;
    const inf = C.info(C.active); if (!inf || !inf.canWrite) return ui.toast(L('Keine Schreibrechte', 'No write permission'));
    const options = [r.values.o1, r.values.o2, r.values.o3, r.values.o4].map(x => x.trim()).filter(Boolean);
    await C.sendPoll({ question: r.values.question.trim(), options, votes: {} });
  };
  C.sendPoll = async poll => {
    const now = Date.now(), inf = C.info(C.active);
    if (!inf || !inf.canWrite) return;
    if (inf.type === 'd' && (inf.other.blocked.includes(DM.uid) || DM.me.blocked.includes(inf.other.id))) return ui.toast(L('Nachricht nicht zustellbar (blockiert)', 'Cannot deliver (blocked)'));
    if (!rateAllowed(inf, now)) return;
    lastSend = now; const id = DM.rid(); C.seen.add(id);
    await db.set('messages', id, { chat: C.active, from: DM.uid, text: '', poll, ts: now, pinned: false, del: null, replyTo: C.replyTo || null, reactions: {} });
    C.replyTo = null; $('replyBar').hidden = true;
  };
  C.votePoll = async (id, index) => {
    const m = db.get('messages', id); if (!m || !m.poll) return;
    await db.update('messages', id, { poll: Object.assign({}, m.poll, { votes: Object.assign({}, m.poll.votes || {}, { [DM.uid]: index }) }) });
  };
  C.renderInfo = inf => {
    const box = $('infoSide'); if (!box) return;
    const ids = inf.type === 'g' ? inf.g.members : inf.type === 'd' ? [DM.uid, inf.other && inf.other.id].filter(Boolean) : null;
    const users = db.all('users').filter(u => !DM.isBanned(u) && (!ids || ids.includes(u.id))), pinned = msgsOf(C.active).filter(m => m.pinned && !m.del);
    const online = users.filter(u => u.status === 'online'), away = users.filter(u => u.status !== 'online');
    box.innerHTML = `<div class="info-title"><b>${L('Chat-Info', 'Chat info')}</b><button class="ib" id="bInfoClose">×</button></div>${inf.type === 'c' ? `<section><h4>${esc(inf.name)}</h4><p>${esc(inf.tab.description || inf.sub)}</p><small>${inf.tab.write === 'all' ? L('Alle dürfen schreiben', 'Everyone can write') : inf.tab.write === 'mods' ? L('Admins & Mods', 'Admins & Mods') : L('Nur Admins', 'Admins only')}</small></section>` : ''}<section><h4>${L('Angeheftet', 'Pinned')} (${pinned.length})</h4>${pinned.map(m => `<div class="info-item">${esc(m.text || (m.image ? L('Bild', 'Image') : m.poll ? L('Umfrage', 'Poll') : ''))}</div>`).join('') || `<small>${L('Keine angehefteten Nachrichten', 'No pinned messages')}</small>`}</section><section><h4>${L('Online', 'Online')} · ${online.length}</h4>${online.map(u => `<div class="info-member">${ui.avatar(u, 25)}<span>${esc(u.displayName)}</span></div>`).join('') || `<small>—</small>`}</section><section><h4>${L('Offline / Abwesend', 'Offline / Away')} · ${away.length}</h4>${away.slice(0, 40).map(u => `<div class="info-member">${ui.avatar(u, 25)}<span>${esc(u.displayName)}</span></div>`).join('') || `<small>—</small>`}</section>`;
    const close = $('bInfoClose'); if (close) close.onclick = () => $('main').classList.add('info-collapsed');
  };

  C.open = id => {
    if (!C.info(id)) return;
    C.active = id; markRead(id); $('main').classList.add('has-chat'); renderSide(); renderChat(true);
  };
  C.openDM = uid => C.open(dmId(DM.uid, uid));

  C.update = force => {
    if (!$('main')) return;
    if (DM.watermark) { DM.watermark.refresh(); DM.watermark.notify(); }
    if (!db.get('tabs', C.tab)) C.tab = 'striker27';
    notifyNew();
    if (!C.info(C.active)) { C.active = 'c:' + C.tab; $('main').classList.remove('has-chat'); force = true; }
    renderTabs(); renderSide(); renderChat(force); $('bProf').innerHTML = ui.avatar(DM.me, 30);
    if (isAdmin() && $('bAdmin')) {
      const count = (DM.feedback ? DM.feedback.openCount() : 0) + (DM.social ? DM.social.openReportCount() : 0) + (DM.watermark ? DM.watermark.pendingCount() : 0);
      $('bAdmin').classList.toggle('attention', count > 0);
      $('topFeedbackCount').textContent = count ? `(${count})` : '';
    }
    if (C.area !== 'chat' && DM.social) DM.social.render(C.area);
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
    $('tabs').innerHTML = db.all('tabs').sort((a, b) => (a.order ?? 1e15) - (b.order ?? 1e15)).map(t => `<button class="tab ${t.id === C.tab ? 'on' : ''}" data-tab="${t.id}">${esc(t.icon || '💬')} ${esc(t.name)}</button>`).join('') +
      (isAdmin() ? `<button class="tab add" data-tab="+" title="${L('Reiter hinzufügen', 'Add tab')}">＋</button>` : '');
  }

  const item = (id, ico, title, sub, badge, cls = '') => `<div class="it ${cls} ${C.active === id ? 'on' : ''}" data-chat="${id}">${ico}<div class="tx"><b>${title}</b><small>${sub || ''}</small></div>${badge ? `<span class="bd">${badge}</span>` : ''}</div>`;

  function renderSide() {
    const me = DM.me, h = [], state = chatState(), cid = 'c:' + C.tab, tb = db.get('tabs', C.tab);
    h.push(`<div class="sec">${L('Community', 'Community')}</div>` + item(cid, '<span class="ico">📌</span>', esc(tb.name), tb.sandbox ? 'Sandbox' : L('Standard-Community', 'Default community'), unread(cid), 'pinned'));
    h.push(`<div class="sec"><span>${L('Gruppen', 'Groups')}</span><button class="mini" data-act="newg" title="${L('Neue Gruppe', 'New group')}">＋</button></div>`);
    const gs = db.all('groups').filter(g => g.tab === C.tab && g.members.includes(me.id) && !state.hidden.includes('g:' + g.id));
    const activeGroups = gs.filter(g => !state.archived.includes('g:' + g.id));
    activeGroups.forEach(g => {
      const lk = DM.isBanned(g);
      if (lk && g.owner !== me.id && !isAdmin()) h.push(`<div class="it off"><span class="ico">🔒</span><div class="tx"><b>${esc(g.name)}</b><small>${blockedTxt()}</small></div></div>`);
      else h.push(`<div class="it ${C.active === 'g:' + g.id ? 'on' : ''}" data-chat="g:${g.id}">${ui.avatar(g, 34)}<div class="tx"><b>${esc(g.name)}${lk ? ' 🔒' : ''}</b><small>@${esc(g.handle)}</small></div><button class="mini side-action" data-act="archive" data-id="g:${g.id}" title="${L('Archivieren', 'Archive')}">↓</button><button class="mini side-action" data-act="hide" data-id="g:${g.id}" title="${L('Aus Liste entfernen', 'Remove from list')}">×</button></div>`);
    });
    if (!activeGroups.length) h.push(`<div class="muted pad">${L('Keine Gruppen', 'No groups')}</div>`);
    h.push(`<div class="sec">${L('Direktnachrichten', 'Direct messages')}</div>`);
    const last = {};
    db.all('messages').forEach(m => { if (m.chat[0] === 'd' && m.chat.slice(2).split('_').includes(me.id) && (!last[m.chat] || last[m.chat].ts < m.ts)) last[m.chat] = m; });
    if (C.active && C.active[0] === 'd' && !last[C.active]) last[C.active] = { ts: Date.now(), text: '' };
    const ents = Object.entries(last).filter(([id]) => !state.hidden.includes(id)).sort((a, b) => b[1].ts - a[1].ts);
    const activeDMs = ents.filter(([id]) => !state.archived.includes(id));
    const archived = [...gs.filter(g => state.archived.includes('g:' + g.id)).map(g => ['g:' + g.id, { ts: g.created, text: g.name, group: g }]), ...ents.filter(([id]) => state.archived.includes(id))].sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));
    const dmItem = ([id, m], isArchived) => {
      const [a, b] = id.slice(2).split('_'), o = db.get('users', a === me.id ? b : a);
      return `<div class="it ${C.active === id ? 'on' : ''}" data-chat="${id}">${ui.avatar(o, 34)}<div class="tx"><b>${nm(o)}</b><small>${o && DM.isBanned(o) ? blockedTxt() : (m.del ? '…' : esc((m.text || (m.image ? L('Bild', 'Image') : '')).slice(0, 30)))}</small></div>${unread(id) ? `<span class="bd">${unread(id)}</span>` : ''}<button class="mini side-action" data-act="${isArchived ? 'restore' : 'archive'}" data-id="${id}" title="${isArchived ? L('Wiederherstellen', 'Restore') : L('Archivieren', 'Archive')}">${isArchived ? '↑' : '↓'}</button><button class="mini side-action" data-act="hide" data-id="${id}" title="${L('Aus Liste entfernen', 'Remove from list')}">×</button></div>`;
    };
    activeDMs.forEach(e => h.push(dmItem(e, false)));
    if (!activeDMs.length) h.push(`<div class="muted pad">${L('Keine Chats – suche einen @benutzernamen', 'No chats – search a @username')}</div>`);
    h.push(`<div class="sec archive-toggle" data-act="toggle-archive"><span>${L('Archiv', 'Archive')} (${archived.length})</span><span>${C.showArchive ? '⌄' : '›'}</span></div>`);
    if (C.showArchive) {
      if (!archived.length) h.push(`<div class="muted pad">${L('Archiv ist leer', 'Archive is empty')}</div>`);
      archived.forEach(([id, m]) => {
        if (id.startsWith('g:')) { const g = m.group; h.push(`<div class="it" data-chat="${id}">${ui.avatar(g, 34)}<div class="tx"><b>${esc(g.name)}</b><small>@${esc(g.handle)}</small></div><button class="mini side-action" data-act="restore" data-id="${id}">↑</button><button class="mini side-action" data-act="hide" data-id="${id}">×</button></div>`); }
        else h.push(dmItem([id, m], true));
      });
    }
    h.push(`<div class="sec">${L('Freunde', 'Friends')}</div>`);
    const fr = me.friends.map(id => db.get('users', id)).filter(Boolean);
    fr.forEach(u => h.push(`<div class="it" data-dm="${u.id}">${ui.avatar(u, 34)}<div class="tx"><b>${DM.isBanned(u) ? '@' + esc(u.username) : esc(u.displayName)}</b><small>${DM.isBanned(u) ? blockedTxt() : (ST[u.status] || '') + ' · @' + esc(u.username)}</small></div></div>`));
    if (!fr.length) h.push(`<div class="muted pad">${L('Noch keine Freunde', 'No friends yet')}</div>`);
    $('sideList').innerHTML = h.join('');
  }

  let lastHtml = '';
  function renderChat(force) {
    const id = C.active, inf = C.info(id), me = DM.me; if (!inf) return;
    $('officialBanner').innerHTML = inf.type === 'c' ? `<div class="official-banner">⚽ ${L('Offizielles Spiel & Download:', 'Official game & download:')} <a href="https://github.com/Striker-DM-Sports/Striker-27" target="_blank" rel="noopener noreferrer">STRIKER 27 ${L('auf GitHub', 'on GitHub')}</a></div>` : '';
    $('chead').innerHTML = `<button class="ib back" id="bBack">←</button>${inf.type === 'g' ? ui.avatar({ displayName: inf.name, avatar: inf.avatar }, 40) : inf.type === 'd' ? ui.avatar(inf.other, 40) : `<span class="ico">${inf.icon}</span>`}
      <div class="ht"><b>${esc(inf.name)}</b><small>${inf.type === 'd' && inf.other ? (ST[inf.other.status] || '') + ' · ' + esc(inf.sub) : esc(inf.sub)}</small></div>${inf.type === 'g' && inf.mem ? `<button class="ib" id="bGset" title="${L('Gruppen-Einstellungen', 'Group settings')}">⚙</button>` : ''}${inf.type === 'c' && isAdmin() ? `<button class="ib" id="bTset" title="${L('Community-Einstellungen', 'Community settings')}">⚙</button>` : ''}<button class="ib" id="bInfo" title="${L('Info-Seitenleiste', 'Info sidebar')}">ⓘ</button>`;
    $('bBack').onclick = () => { $('main').classList.remove('has-chat'); if (matchMedia('(max-width:760px)').matches) $('main').classList.remove('sidebar-collapsed'); };
    if ($('bGset')) $('bGset').onclick = () => C.groupSettings(inf.g.id);
    if ($('bTset')) $('bTset').onclick = () => C.tabSettings(inf.tab.id);
    const inp = $('msgIn'); inp.disabled = !inf.canWrite;
    inp.placeholder = inf.canWrite ? L('Nachricht schreiben …', 'Write a message …') : L('Nur Leserechte', 'Read-only');
    $('bImage').disabled = !inf.canWrite; $('bPoll').disabled = !inf.canWrite;
    const list = inf.canRead ? msgsOf(id) : [];
    const pin = list.find(m => m.pinned && !m.del);
    $('pinned').innerHTML = pin ? `<div class="pinbar">📌 <b>${nm(db.get('users', pin.from))}:</b> <span>${esc((pin.text || (pin.image ? L('Bild', 'Image') : pin.poll ? pin.poll.question : '')).slice(0, 160))}</span></div>` : '';
    let html = '';
    if (inf.locked) html += `<div class="empty">🔒 ${inf.own || isAdmin() ? `${L('Gruppe gesperrt bis', 'Group locked until')} ${ui.fmt(inf.g.ban.until)} – ${L('Grund', 'Reason')}: ${esc(inf.g.ban.reason)}` : L('Diese Gruppe wurde gesperrt', 'This group was blocked')}</div>`;
    html += list.map(m => {
      const mine = m.from === me.id, s = db.get('users', m.from); let body;
      if (m.del) body = (DM.canModerate(me) || mine) ? `<i class="del">🚫 ${L('Nachricht entfernt', 'Message removed')} – ${L('Grund', 'Reason')}: ${esc(m.del.reason)}</i>` + (DM.canModerate(me) ? `<div class="orig">${esc(m.text || '')}</div>` : '') : `<i class="del">${blockedTxt()}</i>`;
      else body = `${m.image ? `<img class="chat-image" src="${esc(m.image)}" alt="${L('Gesendetes Bild', 'Sent image')}">` : ''}${m.text ? `<div class="msg-text">${renderMarkdown(m.text)}</div>` : ''}${m.poll ? `<div class="poll"><b>${esc(m.poll.question)}</b>${m.poll.options.map((o, ix) => { const count = Object.values(m.poll.votes || {}).filter(v => Number(v) === ix).length; return `<button type="button" class="poll-option ${(m.poll.votes || {})[me.id] === ix ? 'selected' : ''}" data-poll="${m.id}" data-option="${ix}"><span>${esc(o)}</span><b>${count}</b></button>`; }).join('')}<small>${Object.keys(m.poll.votes || {}).length} ${L('Stimmen', 'votes')}</small></div>` : ''}`;
      const parent = m.replyTo && db.get('messages', m.replyTo);
      const quote = parent ? `<div class="orig reply-quote"><b>${nm(db.get('users', parent.from))}</b> · ${esc((parent.text || (parent.image ? L('Bild', 'Image') : '')).slice(0, 130))}</div>` : '';
      const reactions = m.reactions || {};
      const reactHtml = Object.keys(reactions).filter(x => reactions[x] && reactions[x].length).map(x => `<button class="reaction ${reactions[x].includes(me.id) ? 'selected' : ''}" data-react="${esc(x)}" data-mid="${m.id}">${esc(x)} ${reactions[x].length}</button>`).join('');
      const palette = ['👍', '❤️', '😂', '😮', '😢', '🎉'].map(x => `<button class="msg-action emoji-action" data-react="${x}" data-mid="${m.id}" title="${L('Reagieren', 'React')}: ${x}">${x}</button>`).join('');
      const role = s && s.role, tag = role === 'admin' ? 'Admin' : role === 'moderator' ? 'Mod' : role === 'vip' ? 'VIP' : role === 'beta' ? 'Beta' : '';
      return `<div class="message-row ${mine ? 'mine' : ''}" data-row="${m.id}">${ui.avatar(s || { displayName: '?' }, 30)}<div class="msg ${mine ? 'mine' : ''}" data-id="${m.id}"><span class="who" data-u="${m.from}">${nm(s)}${tag ? `<em class="role-badge role-${role}">${tag}</em>` : ''}${DM.isBanned(s) ? ` <em>(${blockedTxt()})</em>` : ''}</span>${m.pinned && !m.del ? ' 📌' : ''}${m.editedAt ? `<span class="edited-label">${L('bearbeitet', 'edited')}</span>` : ''}${quote}<div class="msg-body">${body}</div><div class="message-tools">${reactHtml}<button class="msg-action" data-reply="${m.id}" title="${L('Antworten', 'Reply')}">↩</button>${palette}</div><small>${ui.fmt(m.ts)}</small></div></div>`;
    }).join('');
    if (!list.length && !inf.locked) html += `<div class="empty">${L('Noch keine Nachrichten', 'No messages yet')}</div>`;
    if (visible()) markRead(id);
    const box = $('msgs'), sig = id + '|' + html;
    if (sig === lastHtml && !force) { C.renderInfo(inf); C.renderSuggestions(); return; } lastHtml = sig;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 90, top = box.scrollTop;
    box.innerHTML = html;
    box.scrollTop = (near || force) ? box.scrollHeight : top;
    const reply = C.replyTo && db.get('messages', C.replyTo);
    const rb = $('replyBar'); rb.hidden = !reply; rb.innerHTML = reply ? `<span>${L('Antwort auf', 'Replying to')} <b>${nm(db.get('users', reply.from))}</b>: ${esc((reply.text || (reply.image ? L('Bild', 'Image') : '')).slice(0, 100))}</span><button type="button" class="mini" id="replyCancel">×</button>` : '';
    if (reply) $('replyCancel').onclick = () => { C.replyTo = null; renderChat(true); };
    C.renderInfo(inf);
    C.renderSuggestions();
  }

  function renderMarkdown(text) {
    return esc(text).replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>').replace(/__([^_\n]+)__/g, '<u>$1</u>');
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
    box.addEventListener('click', e => {
      const reaction = e.target.closest('[data-react]');
      if (reaction) { e.stopPropagation(); C.react(reaction.dataset.mid, reaction.dataset.react); return; }
      const reply = e.target.closest('[data-reply]');
      if (reply) { e.stopPropagation(); C.replyTo = reply.dataset.reply; renderChat(true); $('msgIn').focus(); return; }
      const poll = e.target.closest('[data-poll]'); if (poll) { e.stopPropagation(); C.votePoll(poll.dataset.poll, Number(poll.dataset.option)); return; }
      const w = e.target.closest('.who'); if (w) C.userCard(w.dataset.u);
    });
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
    items.push([L('↩ Antworten', '↩ Reply'), () => { C.replyTo = id; renderChat(true); $('msgIn').focus(); }]);
    if (inf.canPin && !m.del) items.push([m.pinned ? L('📌 Lösen', '📌 Unpin') : L('📌 Anpinnen', '📌 Pin'), () => pin(m)]);
    if (m.from === DM.uid && !m.del && m.text) items.push([L('✎ Bearbeiten', '✎ Edit'), () => C.editMessage(m)]);
    if (m.from === DM.uid || (inf.type === 'g' && inf.own) || DM.canModerate(DM.me)) items.push([L('🗑 Löschen', '🗑 Delete'), () => del(m, inf)]);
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
    if (DM.canModerate(DM.me) && m.from !== DM.uid) return C.adminDelete(m);
    if (await ui.confirm(L('Nachricht löschen?', 'Delete message?'))) await db.del('messages', m.id);
  }

  let lastSend = 0;
  async function send(e) {
    e.preventDefault();
    const inp = $('msgIn'), text = inp.value.trim(); if (!text) return;
    const inf = C.info(C.active); if (!inf || !inf.canWrite) return ui.toast(L('Keine Schreibrechte', 'No write permission'));
    const now = Date.now();
    if (!rateAllowed(inf, now)) return;
    if (inf.type === 'd' && (inf.other.blocked.includes(DM.uid) || DM.me.blocked.includes(inf.other.id))) return ui.toast(L('Nachricht nicht zustellbar (blockiert)', 'Cannot deliver (blocked)'));
    lastSend = now; inp.value = ''; C.resizeComposer(); C.renderSuggestions();
    const id = DM.rid(); C.seen.add(id);
    await db.set('messages', id, { chat: C.active, from: DM.uid, text: text.slice(0, 2000), ts: now, pinned: false, del: null, replyTo: C.replyTo || null, reactions: {} });
    C.replyTo = null; $('replyBar').hidden = true;
    $('msgs').scrollTop = $('msgs').scrollHeight;
  }

  async function sendImage(image) {
    const inf = C.info(C.active); if (!inf || !inf.canWrite) return ui.toast(L('Keine Schreibrechte', 'No write permission'));
    const now = Date.now();
    if (!rateAllowed(inf, now)) return;
    if (inf.type === 'd' && (inf.other.blocked.includes(DM.uid) || DM.me.blocked.includes(inf.other.id))) return ui.toast(L('Nachricht nicht zustellbar (blockiert)', 'Cannot deliver (blocked)'));
    lastSend = now; const id = DM.rid(); C.seen.add(id);
    await db.set('messages', id, { chat: C.active, from: DM.uid, text: '', image, ts: now, pinned: false, del: null, replyTo: C.replyTo || null, reactions: {} });
    C.replyTo = null; $('replyBar').hidden = true; $('msgs').scrollTop = $('msgs').scrollHeight;
  }
  C.react = async (id, emoji) => {
    const m = db.get('messages', id); if (!m) return;
    const reactions = Object.assign({}, m.reactions || {}), users = new Set(reactions[emoji] || []);
    users.has(DM.uid) ? users.delete(DM.uid) : users.add(DM.uid);
    if (users.size) reactions[emoji] = [...users]; else delete reactions[emoji];
    await db.update('messages', id, { reactions });
  };

  function rateAllowed(inf, now) {
    if (DM.me.mute && DM.me.mute.until > now && !isAdmin()) { ui.toast(L('Du bist vorübergehend stummgeschaltet.', 'You are temporarily muted.')); return false; }
    const seconds = Math.max(0, Number(inf.tab && inf.tab.slowmode !== undefined ? inf.tab.slowmode : 1));
    if (seconds && now - lastSend < seconds * 1000) { ui.toast(L('Slowmode: bitte kurz warten', 'Slowmode: please wait')); return false; }
    lastSend = now; return true;
  }

  C.editMessage = async m => {
    const r = await ui.open({ title: L('Nachricht bearbeiten', 'Edit message'), html: `<label>${L('Nachricht', 'Message')}<textarea name="text" rows="5" maxlength="2000">${esc(m.text || '')}</textarea></label>`, actions: [cancelBtn(), { id: 'save', label: L('Speichern', 'Save'), cls: 'primary', validate: v => v.text.trim() ? '' : L('Nachricht darf nicht leer sein.', 'Message cannot be empty.') }] });
    if (r && r.action === 'save' && db.get('messages', m.id)) await db.update('messages', m.id, { text: r.values.text.slice(0, 2000), editedAt: Date.now() });
  };

  C.tabSettings = id => ui.open({
    title: L('Community-Einstellungen', 'Community settings'),
    html: (() => { const t = db.get('tabs', id); return `<label>${L('Name', 'Name')}<input name="name" maxlength="40" value="${esc(t.name)}"></label><label>${L('Icon / Emoji', 'Icon / emoji')}<input name="icon" maxlength="8" value="${esc(t.icon || '💬')}"></label><label>${L('Beschreibung', 'Description')}<textarea name="description" rows="3" maxlength="300">${esc(t.description || '')}</textarea></label><label>${L('Schreibrechte', 'Writing permissions')}<select name="write"><option value="admins" ${t.write === 'all' || t.write === 'mods' || t.sandbox ? '' : 'selected'}>${L('Nur Admins', 'Admins only')}</option><option value="mods" ${t.write === 'mods' ? 'selected' : ''}>${L('Admins & Mods', 'Admins & Mods')}</option><option value="all" ${t.write === 'all' || t.sandbox ? 'selected' : ''}>${L('Alle', 'Everyone')}</option></select></label><label>${L('Slowmode (Sekunden)', 'Slowmode (seconds)')}<input name="slowmode" type="number" min="0" max="300" value="${Number(t.slowmode ?? 1)}"></label>`; })(),
    actions: [cancelBtn(), { id: 'save', label: L('Speichern', 'Save'), cls: 'primary', validate: v => v.name.trim().length < 2 ? L('Name zu kurz', 'Name too short') : (!Number.isFinite(Number(v.slowmode)) || Number(v.slowmode) < 0 || Number(v.slowmode) > 300 ? L('Slowmode muss zwischen 0 und 300 liegen.', 'Slowmode must be between 0 and 300.') : '') }],
    mount: (body, close) => {
      const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'btn danger'; clear.textContent = L('Chat leeren', 'Clear chat');
      clear.onclick = async () => {
        if (!await ui.confirm(L('Alle Nachrichten in diesem Reiter löschen?', 'Delete all messages in this tab?'))) return;
        for (const m of db.all('messages').filter(m => m.chat === 'c:' + id)) await db.del('messages', m.id);
        ui.toast(L('Chat geleert.', 'Chat cleared.'));
      };
      body.append(clear);
      const move = async delta => {
        const all = db.all('tabs').sort((a, b) => Number(a.order || 0) - Number(b.order || 0)), ix = all.findIndex(x => x.id === id), other = all[ix + delta];
        if (!other) return;
        await db.update('tabs', id, { order: other.order }); await db.update('tabs', other.id, { order: all[ix].order });
      };
      const up = document.createElement('button'); up.type = 'button'; up.className = 'btn'; up.textContent = L('↑ Nach oben', '↑ Move up'); up.onclick = () => move(-1);
      const down = document.createElement('button'); down.type = 'button'; down.className = 'btn'; down.textContent = L('↓ Nach unten', '↓ Move down'); down.onclick = () => move(1);
      body.append(up, down);
      if (id !== 'striker27') {
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn danger'; remove.textContent = L('Reiter löschen', 'Delete tab');
        remove.onclick = async () => {
          if (!await ui.confirm(L('Reiter und alle zugehörigen Nachrichten löschen?', 'Delete this tab and all its messages?'))) return;
          for (const m of db.all('messages').filter(m => m.chat === 'c:' + id)) await db.del('messages', m.id);
          for (const g of db.all('groups').filter(g => g.tab === id)) await db.update('groups', g.id, { tab: 'striker27' });
          await db.del('tabs', id); if (C.tab === id) { C.tab = 'striker27'; C.active = 'c:striker27'; } close();
        };
        body.append(remove);
      }
    }
  }).then(async r => {
    if (!r || r.action !== 'save') return;
    const current = db.get('tabs', id); if (!current) return;
    await db.update('tabs', id, { name: r.values.name.trim(), icon: r.values.icon.trim() || '💬', description: r.values.description.trim(), write: r.values.write, sandbox: r.values.write === 'all', slowmode: Number(r.values.slowmode) });
  });

  // Nutzerkarte: Freund / Blockieren / Nachricht
  C.userCard = uid => ui.open({
    title: L('Profil', 'Profile'),
    mount: body => {
      const draw = () => {
        const u = db.get('users', uid), me = DM.me;
        if (!u) { body.innerHTML = `<p>${L('Nutzer nicht gefunden', 'User not found')}</p>`; return; }
        const self = u.id === me.id, f = me.friends.includes(uid), b = me.blocked.includes(uid);
        if (DM.isBanned(u)) { body.innerHTML = `<div class="ucard">${ui.avatar({ displayName: '?' }, 64)}<h4>${u.username ? '@' + esc(u.username) + ' ' : ''}${blockedTxt()}</h4>${isAdmin() || self ? `<div class="reason">${L('Grund', 'Reason')}: ${esc(u.ban.reason)}</div>` : ''}</div>`; return; }
        body.innerHTML = `<div class="ucard">${ui.avatar(u, 64)}<h4>${esc(u.displayName)} ${u.role && u.role !== 'user' ? `<span class="tag role-${esc(u.role)}">${esc(u.role)}</span>` : ''}</h4><div class="muted">${u.username ? '@' + esc(u.username) : ''}</div><div>${ST[u.status] || ''}</div><p>${esc(u.bio) || '<span class="muted">—</span>'}</p></div>
        ${self ? '' : `<div class="row">${b ? '' : `<button class="btn primary" id="ucMsg">💬 ${L('Nachricht', 'Message')}</button>`}<button class="btn" id="ucFr">${f ? L('Freund entfernen', 'Remove friend') : L('Zu Freunden hinzufügen', 'Add to friends')}</button><button class="btn danger" id="ucBl">${b ? L('Entsperren', 'Unblock') : L('Blockieren', 'Block')}</button>${me.role === 'moderator' && u.role !== 'admin' ? `<button class="btn" id="ucMute">${u.mute && u.mute.until > Date.now() ? L('Stumm aufheben', 'Unmute') : L('Stummschalten', 'Mute')}</button>` : ''}</div>`}`;
        if (self) return;
        if ($('ucMsg')) $('ucMsg').onclick = () => { body.closest('.overlay').remove(); C.openDM(uid); };
        $('ucFr').onclick = async () => { await db.update('users', me.id, { friends: f ? me.friends.filter(x => x !== uid) : [...me.friends, uid] }); draw(); };
        $('ucBl').onclick = async () => { await db.update('users', me.id, { blocked: b ? me.blocked.filter(x => x !== uid) : [...me.blocked, uid], friends: b ? me.friends : me.friends.filter(x => x !== uid) }); draw(); };
        if ($('ucMute')) $('ucMute').onclick = async () => { if (u.mute && u.mute.until > Date.now()) await db.update('users', uid, { mute: null }); else { const r = await ui.reason(L('User stummschalten', 'Mute user'), true); if (r) await db.update('users', uid, { mute: { until: Date.now() + r.days * 864e5, reason: r.reason, by: me.id } }); } draw(); };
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
          const h = norm(v.h); if (!HRE.test(h)) return L('@gruppenname: 3–20 Zeichen (a-z, A-Z, 0-9, _, -, .)', '@groupname: 3–20 chars (a-z, A-Z, 0-9, _, -, .)');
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
          const handle = norm($b('#gsU').value);
          if (!HRE.test(handle)) { err.textContent = L('Ungültiger @Benutzername. Erlaubt: a-z, A-Z, 0-9, _, -, . (3–20 Zeichen).', 'Invalid @username. Allowed: a-z, A-Z, 0-9, _, -, . (3–20 chars).'); return; }
          const u = db.all('users').find(x => x.username === handle);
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
