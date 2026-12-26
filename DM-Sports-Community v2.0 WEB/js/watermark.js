/* ===== v2.0 Wasserzeichen, User-Anfragen und Admin-Prüfung ===== */
(function () {
  const W = DM.watermark = {}, db = DM.db, ui = DM.ui, L = DM.L, esc = DM.esc;
  const categories = [
    ['rules', 'Allgemeines Verhalten & Regeln'],
    ['messages', 'Geschriebene Chat-Nachrichten'],
    ['groups', 'Eigene Gruppen & Aktivität'],
    ['channels', 'Erstellte DM-Kanäle']
  ];
  const reviewedKey = () => 'dm_watermark_notified_' + DM.uid;
  const notified = () => { try { return JSON.parse(localStorage.getItem(reviewedKey()) || '[]'); } catch (_) { return []; } };

  W.flash = () => {
    const el = document.getElementById('versionFlash'); if (!el) return;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(W.flashTimer); W.flashTimer = setTimeout(() => el.classList.remove('show'), 2200);
  };
  W.refresh = () => {
    const el = document.getElementById('watermarkBadge'); if (!el) return;
    const visible = !!DM.me && DM.me.role !== 'admin' && DM.me.watermarkRemoved !== true;
    el.textContent = visible ? 'DM-Sports Community v2.0' : '';
    el.classList.toggle('visible', visible);
  };
  W.pendingCount = () => db.all('watermarkRequests').filter(r => r.status === 'pending').length;
  W.notify = () => {
    if (!DM.uid) return;
    const done = notified(); let changed = false;
    db.all('watermarkRequests').filter(r => r.user === DM.uid && r.status && r.status !== 'pending' && !done.includes(r.id)).forEach(r => {
      ui.toast(r.status === 'approved' ? L('Deine Wasserzeichen-Anfrage wurde genehmigt. Das Wasserzeichen wurde entfernt.', 'Your watermark request was approved. The watermark has been removed.') : L('Deine Wasserzeichen-Anfrage wurde abgelehnt. Details findest du in den Einstellungen.', 'Your watermark request was declined. See Settings for details.'));
      done.push(r.id); changed = true;
    });
    if (changed) try { localStorage.setItem(reviewedKey(), JSON.stringify(done)); } catch (_) { }
  };

  W.renderSettings = body => {
    body.querySelector('.watermark-settings')?.remove();
    const me = DM.me, mine = db.all('watermarkRequests').filter(r => r.user === DM.uid).sort((a, b) => b.created - a.created);
    const pending = mine.some(r => r.status === 'pending');
    const section = document.createElement('section'); section.className = 'watermark-settings';
    section.innerHTML = `<h3>${L('Wasserzeichen entfernen anfragen', 'Request watermark removal')}</h3>${me?.watermarkRemoved ? `<div class="watermark-result approved">${L('Das Wasserzeichen wurde für dein Konto dauerhaft entfernt.', 'The watermark has been permanently removed for your account.')}</div>` : `<p class="muted">${L('Schreibe kurz, warum das Wasserzeichen entfernt werden soll.', 'Briefly explain why the watermark should be removed.')}</p><label>${L('Begründung', 'Reason')}<textarea class="wm-reason" maxlength="1000" rows="3" ${pending ? 'disabled' : ''}></textarea></label><button class="btn primary wm-submit" ${pending ? 'disabled' : ''}>${pending ? L('Anfrage wird geprüft', 'Request under review') : L('Anfrage senden', 'Send request')}</button>`}<div class="wm-history">${mine.map(r => `<article class="wm-ticket"><b>${r.status === 'pending' ? L('In Prüfung', 'Under review') : r.status === 'approved' ? L('Genehmigt', 'Approved') : L('Abgelehnt', 'Declined')}</b><small>${ui.fmt(r.created)}</small><p>${esc(r.reason)}</p>${r.status === 'approved' ? `<div class="watermark-result approved">${L('Freigegeben – Wasserzeichen entfernt.', 'Approved – watermark removed.')}${Number.isFinite(r.average) ? ` · ${r.average.toFixed(1).replace('.', ',')} ⭐` : ''}</div>` : ''}${r.status === 'rejected' ? `<div class="watermark-result">${L('Die Anfrage wurde abgelehnt.', 'The request was declined.')}${r.reviewNote ? ' ' + esc(r.reviewNote) : ''}${Number.isFinite(r.average) ? ` · ${r.average.toFixed(1).replace('.', ',')} ⭐` : ''}</div>` : ''}</article>`).join('')}</div>`;
    section.querySelector('.wm-submit')?.addEventListener('click', async () => {
      const reason = section.querySelector('.wm-reason').value.trim();
      if (reason.length < 5) return ui.toast(L('Bitte eine kurze Begründung mit mindestens 5 Zeichen eingeben.', 'Please enter a short reason of at least 5 characters.'));
      if (db.all('watermarkRequests').some(r => r.user === DM.uid && r.status === 'pending')) return ui.toast(L('Es gibt bereits eine offene Anfrage.', 'You already have a pending request.'));
      await db.set('watermarkRequests', DM.rid(), { user: DM.uid, reason: reason.slice(0, 1000), status: 'pending', created: Date.now(), scores: null, average: null });
      ui.toast(L('Anfrage an die Admins gesendet.', 'Request sent to admins.')); W.renderSettings(body); DM.chat?.update();
    });
    body.append(section);
  };

  function activityHtml(uid) {
    const user = db.get('users', uid), messages = db.all('messages').filter(m => m.from === uid && !m.del).sort((a, b) => b.ts - a.ts).slice(0, 8);
    const groups = db.all('groups').filter(g => g.owner === uid || (g.members || []).includes(uid));
    const channels = db.all('channels').filter(c => c.owner === uid || (c.admins || []).includes(uid));
    const warnings = user?.warnings || [];
    return `<div class="wm-activity-grid"><section><b>${L('Verhalten & Regeln', 'Behavior & rules')}</b><p>${warnings.length} ${L('Verwarnungen', 'warnings')} · ${user?.ban ? L('Sperre vorhanden', 'ban recorded') : L('keine aktive Sperre', 'no active ban')}</p>${warnings.slice(-4).reverse().map(w => `<small>${esc(w.reason || '')}</small>`).join('')}</section><section><b>${L('Chat-Aktivität', 'Chat activity')}</b><p>${db.all('messages').filter(m => m.from === uid && !m.del).length} ${L('Nachrichten insgesamt', 'messages total')}</p>${messages.map(m => `<small class="wm-message">${esc(String(m.text || (m.image ? '[Bild]' : '[Inhalt]')).slice(0, 180))}</small>`).join('') || `<small>—</small>`}</section><section><b>${L('Gruppen', 'Groups')}</b><p>${groups.length} ${L('Gruppenmitgliedschaften', 'group memberships')}</p>${groups.slice(0, 6).map(g => `<small>${g.owner === uid ? '★ ' : ''}${esc(g.name)}</small>`).join('') || `<small>—</small>`}</section><section><b>${L('DM-Kanäle', 'DM channels')}</b><p>${channels.length} ${L('Kanäle', 'channels')}</p>${channels.slice(0, 6).map(c => `<small>${esc(c.name)} · @${esc(c.handle)}</small>`).join('') || `<small>—</small>`}</section></div>`;
  }
  W.adminHtml = () => {
    const requests = db.all('watermarkRequests').filter(r => !qMatch(r)).sort((a, b) => (a.status === 'pending' ? -1 : 1) - (b.status === 'pending' ? -1 : 1) || b.created - a.created);
    if (!requests.length) return `<div class="empty">${L('Keine Wasserzeichen-Anfragen.', 'No watermark requests.')}</div>`;
    return requests.map(r => { const u = db.get('users', r.user); return `<article class="row-card wm-admin-card ${r.status === 'pending' ? 'ticket-open' : ''}"><div class="rc-main"><b>${esc(u?.displayName || L('Gelöschter User', 'Deleted user'))}</b>${u?.username ? ' · @' + esc(u.username) : ''}<span class="tag ${r.status === 'pending' ? 'red' : ''}">${r.status === 'pending' ? L('Offen', 'Open') : r.status === 'approved' ? L('Genehmigt', 'Approved') : L('Abgelehnt', 'Declined')}</span><small>${ui.fmt(r.created)}</small><p>${esc(r.reason)}</p>${Number.isFinite(r.average) ? `<small>${r.average.toFixed(1).replace('.', ',')} ⭐</small>` : ''}</div><div class="rc-act">${r.status === 'pending' ? `<button class="btn sm primary" data-a="wmreview" data-id="${esc(r.id)}">${L('Jetzt prüfen', 'Review now')}</button>` : ''}</div></article>`; }).join('');
  };
  function qMatch(r) { const u = db.get('users', r.user); const q = String(W.query || '').toLowerCase(); return q && !`${r.reason} ${u?.displayName || ''} ${u?.username || ''}`.toLowerCase().includes(q); }

  W.review = async id => {
    if (!DM.canAdmin(DM.me)) return;
    const request = db.get('watermarkRequests', id); if (!request || request.status !== 'pending') return;
    const user = db.get('users', request.user), scores = { rules: 0, messages: 0, groups: 0, channels: 0 };
    let average = 0;
    const result = await ui.open({ title: L('Wasserzeichen-Prüfung', 'Watermark review'), wide: true, html: `<div class="wm-review-user"><b>${esc(user?.displayName || 'User')}</b>${user?.username ? ' · @' + esc(user.username) : ''}<p>${L('Anfrage:', 'Request:')} ${esc(request.reason)}</p></div>${activityHtml(request.user)}<h4 class="wm-score-title">${L('Bewertung Schritt für Schritt', 'Step-by-step rating')}</h4><div class="wm-step-panel"></div><div class="wm-average">${L('Gesamtdurchschnitt', 'Overall average')}: <b>—</b></div>`, actions: [{ id: 'close', label: L('Schließen', 'Close') }], mount: (body, close) => {
      const actions = body.parentElement.querySelector('.acts'); actions.innerHTML = '';
      let step = 0;
      const button = (label, cls, status, enabled) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + cls; b.textContent = label; b.disabled = !enabled; b.onclick = () => close({ action: status, average, scores: Object.assign({}, scores) }); actions.append(b); return b; };
      const normal = button(L('Freigeben & Wasserzeichen entfernen', 'Approve & remove watermark'), 'primary', 'approved', false);
      const mercy = button(L('Gnade walten lassen & trotzdem erlauben', 'Grant an exception'), '', 'approved', false);
      const reject = button(L('Ablehnen (User benachrichtigen)', 'Decline (notify user)'), 'danger', 'rejected', false);
      const draw = () => {
        const [key, label] = categories[step], panel = body.querySelector('.wm-step-panel');
        const values = Object.values(scores).filter(x => x > 0), complete = values.length === categories.length;
        average = values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : 0;
        body.querySelector('.wm-average b').textContent = values.length ? `${average.toFixed(1).replace('.', ',')} ⭐${complete ? '' : ` · ${values.length}/${categories.length}`}` : '—';
        normal.disabled = !complete || average < 2.6;
        mercy.disabled = !complete || average < 2 || average >= 2.6;
        reject.disabled = !complete;
        panel.innerHTML = `<div class="wm-step-label">${L('Kategorie', 'Category')} ${step + 1} / ${categories.length}</div><b class="wm-step-category">${label}</b><p>${L('Bewerte diesen Bereich mit 1 bis 5 Sternen.', 'Rate this category from 1 to 5 stars.')}</p><div class="wm-stars wm-step-stars">${[1,2,3,4,5].map(n => `<button type="button" data-star="${n}" class="${n <= scores[key] ? 'on' : ''}" aria-label="${n} Sterne">${n <= scores[key] ? '★' : '☆'}</button>`).join('')}</div><div class="wm-step-nav"><button type="button" class="btn sm wm-prev" ${step === 0 ? 'disabled' : ''}>← ${L('Zurück', 'Back')}</button><button type="button" class="btn sm primary wm-next" ${scores[key] ? '' : 'disabled'}>${step === categories.length - 1 ? L('Bewertung abschließen', 'Finish rating') : L('Weiter', 'Next')} →</button></div>`;
        panel.querySelectorAll('[data-star]').forEach(star => star.onclick = () => { scores[key] = Number(star.dataset.star); draw(); });
        panel.querySelector('.wm-prev').onclick = () => { if (step > 0) { step--; draw(); } };
        panel.querySelector('.wm-next').onclick = () => { if (!scores[key]) return; if (step < categories.length - 1) { step++; draw(); } };
      };
      draw();
    } });
    if (!result || !['approved', 'rejected'].includes(result.action)) return;
    const patch = { status: result.action, scores: result.scores, average: result.average, reviewedBy: DM.uid, reviewedAt: Date.now(), reviewNote: '' };
    await db.update('watermarkRequests', id, patch);
    if (result.action === 'approved') await db.update('users', request.user, { watermarkRemoved: true, watermarkRemovedAt: Date.now(), watermarkApprovedBy: DM.uid });
    ui.toast(result.action === 'approved' ? L('Anfrage genehmigt.', 'Request approved.') : L('Anfrage abgelehnt; der User wird benachrichtigt.', 'Request declined; the user will be notified.'));
    DM.admin?.render(); DM.chat?.update();
  };
})();
