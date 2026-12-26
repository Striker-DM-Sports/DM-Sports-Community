/* ===== Verbesserungsvorschläge, Fehlerberichte und Beschwerden ===== */
(function () {
  const L = DM.L, esc = DM.esc, ui = DM.ui, db = DM.db;
  const F = DM.feedback = {};
  const openCount = () => db.all('feedback').filter(t => t.status !== 'done').length;
  F.openCount = openCount;
  F.renderSettings = body => {
    const mine = db.all('feedback').filter(t => t.user === DM.uid).sort((a, b) => b.created - a.created);
    const el = document.createElement('section'); el.className = 'feedback-settings';
    el.innerHTML = `<div class="set"><b>${L('Verbesserungsvorschläge & Beschwerden', 'Suggestions & complaints')}</b>
      <label>${L('Kategorie', 'Category')}<select id="fbCategory"><option value="Vorschlag">${L('Vorschlag', 'Suggestion')}</option><option value="Bug">Bug</option><option value="Beschwerde">${L('Beschwerde', 'Complaint')}</option></select></label>
      <label>${L('Nachricht', 'Message')}<textarea id="fbText" rows="3" maxlength="2000" placeholder="${L('Beschreibe dein Anliegen …', 'Describe your feedback …')}"></textarea></label>
      <button class="btn primary" id="fbSend">${L('Absenden', 'Submit')}</button>
      <div class="fb-history">${mine.length ? mine.map(t => `<article class="fb-ticket ${t.reply && !t.replyRead ? 'fb-new' : ''}"><b>${esc(t.category)} · ${t.status === 'done' ? L('Erledigt', 'Done') : L('Offen', 'Open')}</b><p>${esc(t.text)}</p>${t.reply ? `<div class="fb-reply"><b>${L('Antwort vom Admin', 'Admin reply')}</b><p>${esc(t.reply)}</p>${!t.replyRead ? `<button class="btn sm" data-fbread="${esc(t.id)}">${L('Gelesen', 'Mark read')}</button>` : ''}</div>` : ''}</article>`).join('') : `<small>${L('Noch keine Tickets.', 'No tickets yet.')}</small>`}</div>
      </div>`;
    body.append(el);
    el.querySelector('#fbSend').onclick = async () => {
      const text = el.querySelector('#fbText').value.trim();
      if (text.length < 5) return ui.toast(L('Bitte mindestens 5 Zeichen eingeben.', 'Please enter at least 5 characters.'));
      const me = DM.me;
      await db.set('feedback', DM.rid(), { user: DM.uid, displayName: me.displayName, username: me.username || null, category: el.querySelector('#fbCategory').value, text: text.slice(0, 2000), created: Date.now(), status: 'open', reply: '', replyAt: 0, replyRead: false });
      ui.toast(L('Ticket gesendet.', 'Ticket submitted.'));
      el.querySelector('#fbText').value = '';
      F.renderSettings(body);
    };
    el.onclick = e => {
      const b = e.target.closest('[data-fbread]'); if (!b) return;
      db.update('feedback', b.dataset.fbread, { replyRead: true });
    };
  };
  F.answer = async id => {
    const t = db.get('feedback', id); if (!t) return;
    const r = await ui.open({ title: L('Antwort auf Ticket', 'Reply to ticket'), html: `<div class="muted">${esc(t.category)} · ${esc(t.displayName || '')}</div><p class="fb-original">${esc(t.text)}</p><label>${L('Antwort', 'Reply')}<textarea name="reply" rows="4" maxlength="2000">${esc(t.reply || '')}</textarea></label>`, actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, { id: 'ok', label: L('Antworten', 'Reply'), cls: 'primary', validate: v => v.reply.trim().length < 2 ? L('Antwort ist zu kurz.', 'Reply is too short.') : '' }] });
    if (r && r.action === 'ok') await db.update('feedback', id, { reply: r.values.reply.trim().slice(0, 2000), replyAt: Date.now(), replyRead: false });
  };
})();
