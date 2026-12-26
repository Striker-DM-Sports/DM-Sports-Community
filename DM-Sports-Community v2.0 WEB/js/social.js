/* ===== DM-Kanäle, Feed und Stories ===== */
(function () {
  const L = DM.L, esc = DM.esc, ui = DM.ui, db = DM.db, $ = id => document.getElementById(id);
  const S = DM.social = { mode: 'algo', channel: null, screen: 'channels' };
  const DAY = 864e5;
  const user = () => DM.me;
  const isSiteAdmin = () => DM.canAdmin(user());
  const isMuted = () => !!(user() && user().mute && user().mute.until > Date.now() && !isSiteAdmin());
  const getChannel = id => db.get('channels', id);
  const postsFor = id => db.all('channelPosts').filter(p => p.channel === id && !p.del).sort((a, b) => b.ts - a.ts);
  const reviewsFor = id => db.all('channelReviews').filter(r => r.channel === id);
  const followsFor = id => db.all('channelFollows').filter(f => f.channel === id);
  const following = id => db.get('channelFollows', id + '_' + DM.uid);
  const manager = c => !!c && (isSiteAdmin() || c.owner === DM.uid || (c.admins || []).includes(DM.uid));
  const rating = id => { const r = reviewsFor(id); return r.length ? r.reduce((a, x) => a + Number(x.stars || 0), 0) / r.length : 0; };
  S.openReportCount = () => db.all('channelReports').filter(r => r.status === 'open').length;

  S.render = area => {
    const root = $('socialWorkspace'); if (!root || root.hidden) return;
    S.screen = area;
    if (area === 'stories') renderStories(root); else if (S.channel) renderChannel(root, S.channel); else renderFeed(root);
  };

  function renderFeed(root) {
    let channels = db.all('channels').filter(c => !c.ban || c.owner === DM.uid || isSiteAdmin());
    const scored = c => {
      const posts = postsFor(c.id), views = posts.reduce((n, p) => n + Number(p.views || 0), 0), likes = posts.reduce((n, p) => n + ((p.likes || []).length), 0);
      const fresh = posts[0] ? Math.max(0, 7 - (Date.now() - posts[0].ts) / DAY) : 0;
      return followsFor(c.id).length * 3 + views * .2 + likes * 8 + rating(c.id) * 90 + fresh * 5;
    };
    channels = channels.filter(c => !S.query || (c.name + ' ' + c.handle + ' ' + c.description).toLowerCase().includes(S.query.toLowerCase()));
    if (S.mode === 'following') channels = channels.filter(c => !!following(c.id));
    if (S.mode === 'top') channels.sort((a, b) => rating(b.id) - rating(a.id) || scored(b) - scored(a));
    else channels.sort((a, b) => scored(b) - scored(a));
    const replies = db.all('channelReports').filter(r => r.user === DM.uid && r.reply).sort((a,b) => b.replyAt - a.replyAt);
    root.innerHTML = `<div class="social-head"><div><h2>📢 DM-Kanäle</h2><p>${L('Entdecke Kanäle aus der Community.', 'Discover community channels.')}</p></div><button class="btn primary" data-social="create">＋ ${L('Kanal erstellen', 'Create channel')}</button></div><div class="social-feedbar"><div class="seg"><button data-mode="algo" class="${S.mode === 'algo' ? 'on' : ''}">${L('Für dich', 'For you')}</button><button data-mode="following" class="${S.mode === 'following' ? 'on' : ''}">${L('Abonniert', 'Following')}</button><button data-mode="top" class="${S.mode === 'top' ? 'on' : ''}">${L('Top-bewertet', 'Top rated')}</button></div><input id="channelSearch" placeholder="${L('Kanal oder @kanalname suchen', 'Search channels or @handle')}" value="${esc(S.query || '')}"></div><div class="channel-grid">${channels.map(channelCard).join('') || `<div class="empty">${L('Noch keine Kanäle. Erstelle den ersten!', 'No channels yet. Create the first one!')}</div>`}</div>${replies.length ? `<section class="my-report-replies"><h3>${L('Antworten auf deine Kanal-Meldungen', 'Replies to your channel reports')}</h3>${replies.map(r=>`<article class="fb-ticket fb-new"><b>${esc(r.reason)} · ${esc(getChannel(r.channel)?.name || '')}</b><p>${esc(r.reply)}</p></article>`).join('')}</section>` : ''}`;
    const create = root.querySelector('[data-social="create"]');
    create.onclick = e => { e.preventDefault(); e.stopPropagation(); createChannel(); };
    root.onclick = e => {
      const mode = e.target.closest('[data-mode]'); if (mode) { S.mode = mode.dataset.mode; renderFeed(root); return; }
    };
    root.querySelectorAll('.channel-card').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('[data-social]')) return;
        openChannel(root, card.dataset.openChannel);
      });
      card.querySelectorAll('[data-social]').forEach(button => button.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        runCardAction(root, button.dataset.social, button.dataset.id);
      }));
    });
    const input = $('channelSearch'); input.oninput = () => { const pos = input.selectionStart; S.query = input.value; renderFeed(root); const next = $('channelSearch'); next.focus(); next.setSelectionRange(pos, pos); };
  }

  function openChannel(root, id) {
    if (!id || !getChannel(id)) return;
    S.channel = id;
    renderChannel(root, id);
  }
  function runCardAction(root, action, id) {
    if (action === 'open') openChannel(root, id);
    else if (action === 'follow') toggleFollow(id);
    else if (action === 'rate') reviewChannel(id);
    else if (action === 'report') report('channel', id);
    else if (action === 'analytics') analytics(id);
    else if (action === 'block') blockChannel(id);
    else if (action === 'delete') deleteChannel(id);
  }

  function channelCard(c) {
    const count = followsFor(c.id).length, avg = rating(c.id), own = manager(c), owner = c.showOwner || own ? (db.get('users', c.owner)?.displayName || L('Kanalteam', 'Channel team')) : L('Kanalteam', 'Channel team');
    return `<article class="channel-card" data-open-channel="${esc(c.id)}"><div class="channel-card-body"><div class="channel-card-heading"><button class="channel-avatar" data-social="open" data-id="${esc(c.id)}" aria-label="${L('Kanal öffnen', 'Open channel')}">${c.image ? `<img src="${esc(c.image)}" alt="">` : `<span>${esc(c.icon || '📢')}</span>`}</button><div class="channel-card-heading-text"><div class="channel-card-title"><button class="text-button" data-social="open" data-id="${esc(c.id)}"><b>${esc(c.name)}</b></button>${c.ban ? '<span class="tag red">🔒</span>' : ''}</div><div class="muted">@${esc(c.handle)} · ${esc(owner)}</div></div></div><p>${esc(c.description)}</p><div class="channel-stats"><span>${count} ${L('Abonnenten', 'subscribers')}</span><span>★ ${avg ? avg.toFixed(1) : '—'}</span>${c.showViews ? `<span>${postsFor(c.id).reduce((n, p) => n + Number(p.views || 0), 0)} ${L('Aufrufe', 'views')}</span>` : ''}</div><div class="row"><button class="btn sm primary" data-social="open" data-id="${esc(c.id)}">${L('Kanal öffnen', 'Open channel')}</button><button class="btn sm ${following(c.id) ? '' : 'primary'}" data-social="follow" data-id="${esc(c.id)}">${following(c.id) ? L('Abonniert', 'Following') : L('Folgen', 'Follow')}</button><button class="btn sm" data-social="rate" data-id="${esc(c.id)}">★ ${L('Bewerten', 'Review')}</button><button class="btn sm" data-social="report" data-id="${esc(c.id)}">⚑ ${L('Melden', 'Report')}</button>${own ? `<button class="btn sm" data-social="analytics" data-id="${esc(c.id)}">${L('Analytics', 'Analytics')}</button>` : ''}${isSiteAdmin() ? `<button class="btn sm danger" data-social="block" data-id="${esc(c.id)}">${c.ban ? L('Entsperren', 'Unblock') : L('Blockieren', 'Block')}</button><button class="btn sm danger" data-social="delete" data-id="${esc(c.id)}">${L('Löschen', 'Delete')}</button>` : ''}</div></div></article>`;
  }

  async function createChannel() {
    if (isMuted()) return ui.toast(L('Du bist vorübergehend stummgeschaltet.', 'You are temporarily muted.'));
    let image = '';
    const r = await ui.open({ title: L('DM-Kanal erstellen', 'Create DM channel'), wide: true, html: `<label>${L('Kanalname', 'Channel name')}<input name="name" maxlength="40"></label><label>@${L('kanalname (3–20 Zeichen: a-z, A-Z, 0-9, _, -, .)', 'handle (3–20 chars: a-z, A-Z, 0-9, _, -, .)')}<input name="handle" maxlength="20" placeholder="mein.kanal"></label><label>${L('Beschreibung', 'Description')}<textarea name="description" rows="3" maxlength="500"></textarea></label><label>${L('Kanalbild (Pflicht)', 'Channel image (required)')}<input id="channelImageFile" type="file" accept="image/*"><input name="image" type="hidden"></label><label class="chk"><input name="showOwner" type="checkbox"> ${L('Ersteller im Kanal anzeigen', 'Show creator in channel')}</label><label class="chk"><input name="showViews" type="checkbox" checked> ${L('Aufrufe öffentlich anzeigen', 'Show views publicly')}</label><label class="chk"><input name="showLikes" type="checkbox" checked> ${L('Likes öffentlich anzeigen', 'Show likes publicly')}</label>`, actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, { id: 'ok', label: L('Erstellen', 'Create'), cls: 'primary', validate: v => { const h = DM.norm(v.handle); if (v.name.trim().length < 2) return L('Kanalname fehlt.', 'Channel name is required.'); if (!DM.HRE.test(h)) return L('Ungültiger @Kanalname. Erlaubt: a-z, A-Z, 0-9, _, -, . (3–20 Zeichen).', 'Invalid @handle. Allowed: a-z, A-Z, 0-9, _, -, . (3–20 chars).'); if (db.all('channels').some(c => c.handle === h)) return L('@Kanalname ist bereits vergeben.', '@handle is already taken.'); if (v.description.trim().length < 5) return L('Bitte eine Beschreibung mit mindestens 5 Zeichen eingeben.', 'Enter a description with at least 5 characters.'); if (!v.image) return L('Bitte ein Kanalbild auswählen.', 'Please choose a channel image.'); return ''; } }] , mount: body => { body.querySelector('#channelImageFile').onchange = async e => { try { image = await ui.compressImage(e.target.files[0]); body.querySelector('[name=image]').value = image; } catch (x) { ui.toast(x.message || String(x)); } }; } });
    if (!r || r.action !== 'ok') return;
    const id = DM.rid();
    await db.set('channels', id, { name: r.values.name.trim(), handle: DM.norm(r.values.handle), description: r.values.description.trim(), image: r.values.image, icon: '📢', owner: DM.uid, admins: [], created: Date.now(), showOwner: r.values.showOwner, showViews: r.values.showViews, showLikes: r.values.showLikes, ban: null });
    S.channel = id; renderChannel($('socialWorkspace'), id);
  }

  function renderChannel(root, id) {
    const c = getChannel(id); if (!c) { S.channel = null; renderFeed(root); return; }
    if (c.ban && !manager(c)) { root.innerHTML = `<button class="btn" data-social="back">← ${L('Zurück', 'Back')}</button><div class="empty">🔒 ${L('Dieser Kanal wurde gesperrt.', 'This channel has been blocked.')}</div>`; root.onclick = () => { S.channel = null; renderFeed(root); }; return; }
    const own = manager(c), posts = postsFor(id), followers = followsFor(id).length, owner = c.showOwner || own ? (db.get('users', c.owner)?.displayName || '') : L('Kanalteam', 'Channel team');
    const show = `social-viewed-${DM.uid}`, viewed = (() => { try { return JSON.parse(localStorage.getItem(show) || '{}'); } catch (_) { return {}; } })();
    for (const p of posts) if (!viewed[p.id]) { viewed[p.id] = true; db.update('channelPosts', p.id, { views: Number(p.views || 0) + 1 }); }
    localStorage.setItem(show, JSON.stringify(viewed));
    const reportReplies = db.all('channelReports').filter(r => r.channel === id && r.user === DM.uid && r.reply), reviews = reviewsFor(id).sort((a,b)=>b.ts-a.ts).slice(0,5);
    root.innerHTML = `<div class="social-head"><button class="btn" data-social="back">← ${L('Zurück', 'Back')}</button><div class="channel-heading">${c.image ? `<img src="${esc(c.image)}" alt="">` : ''}<div><h2>${esc(c.name)}</h2><p>@${esc(c.handle)} · ${esc(owner)}</p><p>${esc(c.description)}</p><small>${followers} ${L('Abonnenten', 'subscribers')} · ★ ${rating(id) ? rating(id).toFixed(1) : '—'} ${c.showViews ? `· ${posts.reduce((n, p) => n + Number(p.views || 0), 0)} ${L('Aufrufe', 'views')}` : ''}</small></div></div><div class="row"><button class="btn ${following(id) ? '' : 'primary'}" data-social="follow" data-id="${esc(id)}">${following(id) ? L('Entfolgen', 'Unfollow') : L('Folgen', 'Follow')}</button><button class="btn" data-social="rate" data-id="${esc(id)}">★ ${L('Bewerten', 'Review')}</button><button class="btn" data-social="report" data-id="${esc(id)}">⚑ ${L('Melden', 'Report')}</button>${own ? `<button class="btn" data-social="invite" data-id="${esc(id)}">${L('Admins einladen', 'Invite admins')}</button><button class="btn" data-social="analytics" data-id="${esc(id)}">${L('Analytics', 'Analytics')}</button><button class="btn" data-social="settings" data-id="${esc(id)}">⚙ ${L('Einstellungen', 'Settings')}</button><button class="btn primary" data-social="post" data-id="${esc(id)}">＋ ${L('Beitrag', 'Post')}</button>` : ''}</div></div>${reviews.length ? `<section class="review-list"><h3>${L('Rezensionen', 'Reviews')}</h3>${reviews.map(r=>`<article class="fb-ticket"><b>${'★'.repeat(Number(r.stars || 0))}</b><small> · ${esc(db.get('users',r.user)?.displayName || L('Mitglied','Member'))}</small><p>${esc(r.text || '')}</p></article>`).join('')}</section>` : ''}${reportReplies.map(r => `<div class="fb-reply"><b>${L('Antwort zu deiner Meldung', 'Reply to your report')}</b><p>${esc(r.reply)}</p></div>`).join('')}<div class="post-list">${posts.map(p => postCard(c, p, own)).join('') || `<div class="empty">${L('Noch keine Beiträge.', 'No posts yet.')}</div>`}</div>`;
    root.onclick = e => {
      const link = e.target.closest('[data-channel]'); if (link) { e.preventDefault(); S.channel = link.dataset.channel; renderChannel(root, S.channel); return; }
      const b = e.target.closest('[data-social]'); if (!b) return; const bid = b.dataset.id;
      if (b.dataset.social === 'back') { S.channel = null; renderFeed(root); }
      if (b.dataset.social === 'follow') toggleFollow(bid);
      if (b.dataset.social === 'rate') reviewChannel(bid);
      if (b.dataset.social === 'report') report('channel', bid);
      if (b.dataset.social === 'invite') inviteAdmin(bid);
      if (b.dataset.social === 'analytics') analytics(bid);
      if (b.dataset.social === 'settings') channelSettings(bid);
      if (b.dataset.social === 'post') createPost(bid);
      if (b.dataset.social === 'like') toggleLike(b.dataset.post);
      if (b.dataset.social === 'share-story') sharePostStory(b.dataset.post);
      if (b.dataset.social === 'report-post') report('post', b.dataset.channel, b.dataset.post);
    };
  }

  function postCard(c, p, own) {
    const liked = (p.likes || []).includes(DM.uid), views = Number(p.views || 0), likes = (p.likes || []).length;
    return `<article class="post-card"><div class="post-by">${esc(c.showOwner || own ? (db.get('users', p.from)?.displayName || '') : L('Kanalteam', 'Channel team'))} · ${ui.fmt(p.ts)}</div>${p.text ? `<p>${renderMentions(p.text)}</p>` : ''}${p.image ? `<img class="post-image" src="${esc(p.image)}" alt="">` : ''}${p.video ? `<a class="video-link" target="_blank" rel="noopener noreferrer" href="${esc(p.video)}">▶ ${L('Video öffnen', 'Open video')}</a>` : ''}<div class="row"><button class="btn sm ${liked ? 'primary' : ''}" data-social="like" data-post="${esc(p.id)}">♥ ${c.showLikes ? likes : L('Gefällt mir', 'Like')}</button>${c.showViews ? `<small>${views} ${L('Aufrufe', 'views')}</small>` : ''}<button class="btn sm" data-social="report-post" data-channel="${esc(c.id)}" data-post="${esc(p.id)}">⚑ ${L('Melden', 'Report')}</button>${own ? `<button class="btn sm" data-social="share-story" data-post="${esc(p.id)}">⭕ ${L('Als Story teilen', 'Share as story')}</button>` : ''}</div></article>`;
  }

  async function toggleFollow(id) {
    const key = id + '_' + DM.uid;
    if (db.get('channelFollows', key)) await db.del('channelFollows', key);
    else await db.set('channelFollows', key, { channel: id, user: DM.uid, created: Date.now() });
    S.render(S.screen);
  }
  async function toggleLike(id) { const p = db.get('channelPosts', id); if (!p) return; const likes = new Set(p.likes || []); likes.has(DM.uid) ? likes.delete(DM.uid) : likes.add(DM.uid); await db.update('channelPosts', id, { likes: [...likes] }); S.render(S.screen); }

  async function reviewChannel(id) {
    const prev = db.get('channelReviews', id + '_' + DM.uid);
    const r = await ui.open({ title: L('Kanal bewerten', 'Review channel'), html: `<label>${L('Sterne (1–5)', 'Stars (1–5)')}<select name="stars">${[1,2,3,4,5].map(x => `<option value="${x}" ${Number(prev && prev.stars) === x ? 'selected' : ''}>${'★'.repeat(x)}</option>`).join('')}</select></label><label>${L('Rezension', 'Review')}<textarea name="text" rows="4" maxlength="1000">${esc(prev && prev.text || '')}</textarea></label>`, actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, { id: 'save', label: L('Speichern', 'Save'), cls: 'primary' }] });
    if (r && r.action === 'save') await db.set('channelReviews', id + '_' + DM.uid, { channel: id, user: DM.uid, stars: Number(r.values.stars), text: r.values.text.trim(), ts: Date.now() });
  }
  async function report(type, channel, post) {
    const r = await ui.open({ title: L('Melden', 'Report'), html: `<label>${L('Grund', 'Reason')}<select name="reason"><option>Spam</option><option>18+ / OnlyFans</option><option>${L('Verbotener Inhalt', 'Prohibited content')}</option><option>${L('Regelverstoß', 'Rule violation')}</option><option>${L('Sonstiges', 'Other')}</option></select></label><label>${L('Details', 'Details')}<textarea name="text" rows="3" maxlength="1000"></textarea></label>`, actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, { id: 'send', label: L('Meldung senden', 'Submit report'), cls: 'danger' }] });
    if (r && r.action === 'send') { await db.set('channelReports', DM.rid(), { type, channel, post: post || null, user: DM.uid, reason: r.values.reason, text: r.values.text.trim(), status: 'open', created: Date.now() }); ui.toast(L('Meldung an das Admin-Team gesendet.', 'Report sent to admins.')); }
  }

  async function createPost(id) {
    if (isMuted()) return ui.toast(L('Du bist vorübergehend stummgeschaltet.', 'You are temporarily muted.'));
    const c = getChannel(id); if (!manager(c)) return;
    let image = '';
    const r = await ui.open({ title: L('Kanalbeitrag erstellen', 'Create channel post'), wide: true, html: `<label>${L('Text', 'Text')}<textarea name="text" rows="4" maxlength="3000"></textarea></label><label>${L('Bild (optional)', 'Image (optional)')}<input id="postFile" type="file" accept="image/*"><input name="image" type="hidden"></label><label>${L('Video-Link (optional)', 'Video link (optional)')}<input name="video" type="url" placeholder="https://…"></label>`, actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, { id: 'send', label: L('Veröffentlichen', 'Publish'), cls: 'primary', validate: v => hasInvalidAt(v.text) ? L('Ungültiger @Name. Erlaubt: a-z, A-Z, 0-9, _, -, .', 'Invalid @name. Allowed: a-z, A-Z, 0-9, _, -, .') : (!v.text.trim() && !v.image && !v.video ? L('Bitte Text, Bild oder Video-Link hinzufügen.', 'Add text, an image, or a video link.') : (v.video && !/^https?:\/\//i.test(v.video) ? L('Video-Link muss mit http:// oder https:// beginnen.', 'Video link must start with http:// or https://.') : '')) }], mount: body => { body.querySelector('#postFile').onchange = async e => { try { image = await ui.compressImage(e.target.files[0]); body.querySelector('[name=image]').value = image; } catch (x) { ui.toast(x.message || String(x)); } }; } });
    if (r && r.action === 'send') await db.set('channelPosts', DM.rid(), { channel: id, from: DM.uid, text: r.values.text.trim(), image: r.values.image, video: r.values.video.trim(), ts: Date.now(), views: 0, likes: [], del: null });
  }

  async function inviteAdmin(id) {
    const c = getChannel(id); if (!c || (c.owner !== DM.uid && !isSiteAdmin())) return;
    const r = await ui.open({ title: L('Kanal-Admin einladen', 'Invite channel admin'), html: `<label>@${L('benutzername', 'username')}<input name="handle" maxlength="20" placeholder="a-z, A-Z, 0-9, _, -, ."></label>`, actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, { id: 'ok', label: L('Einladen', 'Invite'), cls: 'primary', validate: v => !DM.HRE.test(DM.norm(v.handle)) ? L('Ungültiger @Benutzername. Erlaubt: a-z, A-Z, 0-9, _, -, . (3–20 Zeichen).', 'Invalid @username. Allowed: a-z, A-Z, 0-9, _, -, . (3–20 chars).') : '' }] });
    if (!r || r.action !== 'ok') return;
    const u = db.all('users').find(x => x.username === DM.norm(r.values.handle)); if (!u) return ui.toast(L('Nutzer nicht gefunden.', 'User not found.'));
    await db.update('channels', id, { admins: [...new Set([...(c.admins || []), u.id])] });
  }

  async function channelSettings(id) {
    const c = getChannel(id); if (!c || !manager(c)) return;
    const r = await ui.open({ title: L('Kanaleinstellungen', 'Channel settings'), html: `<label>${L('Name', 'Name')}<input name="name" maxlength="40" value="${esc(c.name)}"></label><label>${L('Beschreibung', 'Description')}<textarea name="description" rows="3" maxlength="500">${esc(c.description)}</textarea></label><label class="chk"><input name="showOwner" type="checkbox" ${c.showOwner ? 'checked' : ''}> ${L('Ersteller sichtbar', 'Show creator')}</label><label class="chk"><input name="showViews" type="checkbox" ${c.showViews ? 'checked' : ''}> ${L('Aufrufe anzeigen', 'Show views')}</label><label class="chk"><input name="showLikes" type="checkbox" ${c.showLikes ? 'checked' : ''}> ${L('Likes anzeigen', 'Show likes')}</label>`, actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, { id: 'save', label: L('Speichern', 'Save'), cls: 'primary' }] });
    if (r && r.action === 'save') await db.update('channels', id, { name: r.values.name.trim(), description: r.values.description.trim(), showOwner: r.values.showOwner, showViews: r.values.showViews, showLikes: r.values.showLikes });
  }

  function analytics(id) {
    const c = getChannel(id); if (!manager(c)) return;
    const posts = postsFor(id), follows = followsFor(id).length, views = posts.reduce((n, p) => n + Number(p.views || 0), 0), likes = posts.reduce((n, p) => n + (p.likes || []).length, 0), avg = rating(id), rate = views ? Math.round(likes / views * 100) : 0, top = posts.slice().sort((a, b) => (b.likes || []).length - (a.likes || []).length).slice(0, 5);
    ui.open({ title: L('Kanal-Analytics', 'Channel analytics'), wide: true, html: `<div class="stats-grid"><div><b>${follows}</b><small>${L('Abonnenten', 'Subscribers')}</small></div><div><b>${views}</b><small>${L('Aufrufe', 'Views')}</small></div><div><b>${likes}</b><small>${L('Likes gesamt', 'Total likes')}</small></div><div><b>${rate}%</b><small>${L('Like-Quote', 'Like rate')}</small></div><div><b>${avg ? avg.toFixed(1) : '—'}</b><small>${L('Bewertung', 'Rating')}</small></div></div><h4>${L('Top-Beiträge', 'Top posts')}</h4>${top.map(p => `<div class="info-item">${esc((p.text || p.video || L('Bildbeitrag', 'Image post')).slice(0, 100))} · ${(p.likes || []).length} ♥ · ${p.views || 0} views</div>`).join('') || `<small>${L('Noch keine Beiträge.', 'No posts yet.')}</small>`}`, actions: [{ id: 'x', label: L('Schließen', 'Close'), cls: 'primary' }] });
  }

  async function blockChannel(id) {
    if (!isSiteAdmin()) return; const c = getChannel(id); if (!c) return;
    await db.update('channels', id, { ban: c.ban ? null : { by: DM.uid, ts: Date.now(), reason: L('Admin-Blocker', 'Admin block') } });
  }
  async function deleteChannel(id) {
    if (!isSiteAdmin()) return false; if (!await ui.confirm(L('Kanal und seine Beiträge löschen?', 'Delete channel and its posts?'))) return false;
    for (const p of db.all('channelPosts').filter(p => p.channel === id)) await db.del('channelPosts', p.id);
    for (const f of db.all('channelFollows').filter(f => f.channel === id)) await db.del('channelFollows', f.id);
    await db.del('channels', id); S.channel = null; S.render(S.screen); return true;
  }
  S.adminBlock = async (id, value) => { if (!isSiteAdmin()) return; const c = getChannel(id); if (c) await db.update('channels', id, { ban: value ? { by: DM.uid, ts: Date.now(), reason: L('Admin-Blocker', 'Admin block') } : null }); };
  S.adminDelete = async id => { if (isSiteAdmin() && getChannel(id)) return await deleteChannel(id); return false; };
  S.answerReport = async id => {
    if (!isSiteAdmin()) return; const r = db.get('channelReports', id); if (!r) return;
    const a = await ui.open({ title: L('Auf Meldung antworten', 'Reply to report'), html: `<p>${esc(r.reason)} · ${esc(r.text || '')}</p><label>${L('Antwort', 'Reply')}<textarea name="reply" rows="4" maxlength="1500">${esc(r.reply || '')}</textarea></label>`, actions: [{id:'x',label:L('Abbrechen','Cancel')},{id:'save',label:L('Antworten','Reply'),cls:'primary',validate:v=>v.reply.trim().length<2?L('Antwort ist zu kurz.','Reply is too short.'):''}] });
    if (a && a.action === 'save') await db.update('channelReports', id, { reply: a.values.reply.trim(), replyAt: Date.now() });
  };

  async function sharePostStory(postId) {
    const p = db.get('channelPosts', postId), c = p && getChannel(p.channel); if (!p || !manager(c)) return;
    const hours = 24;
    await db.set('stories', DM.rid(), { user: DM.uid, channel: c.id, post: p.id, text: p.text || '', image: p.image || '', video: p.video || '', created: Date.now(), expiresAt: Date.now() + hours * 3600000, channels: [c.id] });
    ui.toast(L('Als Story geteilt.', 'Shared as a story.'));
  }

  function renderStories(root) {
    const now = Date.now(), stories = db.all('stories').filter(s => Number(s.expiresAt) > now).sort((a, b) => a.created - b.created);
    const grouped = new Map();
    stories.forEach(s => {
      const key = s.channel ? 'c:' + s.channel : 'u:' + s.user;
      if (!grouped.has(key)) grouped.set(key, []); grouped.get(key).push(s);
    });
    const seen = readSeen(), groups = [...grouped.entries()].map(([key, list]) => ({ key, list, latest: list[list.length - 1] })).sort((a, b) => b.latest.created - a.latest.created);
    root.innerHTML = `<div class="social-head"><div><h2>⭕ Stories</h2><p>${L('Aktive Stories · antippen zum Ansehen', 'Active stories · tap to view')}</p></div></div><div class="story-rail"><button class="story-create-circle" data-social="new-story"><span>＋</span><small>${L('Eigene Story', 'Your story')}</small></button>${groups.map(g => { const s = g.latest, u = s.channel ? null : db.get('users', s.user), c = s.channel ? getChannel(s.channel) : null, label = c ? c.name : (u ? u.displayName : L('Unbekannt', 'Unknown')), unseen = g.list.some(x => !seen.includes(x.id)); return `<button class="story-circle ${unseen ? 'unseen' : 'seen'}" data-story-group="${esc(g.key)}"><span class="story-ring">${s.image ? `<img src="${esc(s.image)}" alt="">` : `<span>${esc((c?.icon || (u?.displayName || '?')[0] || '⭕'))}</span>`}</span><small>${esc(label)}</small></button>`; }).join('') || `<div class="story-empty">${L('Noch keine aktiven Stories.', 'No active stories yet.')}</div>`}</div><div class="story-hint">${L('Stories können von ihren Erstellern oder Admins vorzeitig gelöscht werden.', 'Creators and admins can delete stories early.')}</div>`;
    root.onclick = e => {
      const a = e.target.closest('[data-channel]'); if (a) { e.preventDefault(); S.channel = a.dataset.channel; DM.chat.showArea('channels'); return; }
      const b = e.target.closest('[data-social]'); if (b && b.dataset.social === 'new-story') { newStory(); return; }
      const circle = e.target.closest('[data-story-group]'); if (circle) { const g = groups.find(x => x.key === circle.dataset.storyGroup); if (g) openStoryViewer(g.list); }
    };
  }
  function readSeen() { try { return JSON.parse(localStorage.getItem('dm_story_seen_' + DM.uid) || '[]'); } catch (_) { return []; } }
  function openStoryViewer(list) {
    let active = list.filter(s => Number(s.expiresAt) > Date.now()), index = 0, tick = 0, timer = null, closed = false;
    if (!active.length) return;
    const ov = document.createElement('div'); ov.className = 'story-viewer'; document.body.append(ov);
    const stop = () => { closed = true; clearInterval(timer); ov.remove(); if (DM.chat?.area === 'stories') S.render('stories'); };
    const removeStory = async id => { const s = db.get('stories', id); if (!s || (s.user !== DM.uid && !isSiteAdmin())) return; await db.del('stories', id); active = active.filter(x => x.id !== id); if (!active.length) return stop(); index = Math.min(index, active.length - 1); draw(); };
    const change = delta => { index += delta; if (index >= active.length) return stop(); if (index < 0) index = active.length - 1; tick = 0; draw(); };
    const draw = () => {
      if (closed) return;
      const s = active[index]; if (!s || s.expiresAt <= Date.now()) return change(1);
      const c = s.channel ? getChannel(s.channel) : null, u = db.get('users', s.user), author = c ? c.name : (u ? u.displayName : L('Unbekannt', 'Unknown'));
      const remaining = Math.max(0, s.expiresAt - Date.now()), mins = Math.floor(remaining / 60000), hours = Math.floor(mins / 60), timeLabel = hours ? `${hours}h ${mins % 60}m` : `${mins}m`;
      const liked = (s.likes || []).includes(DM.uid), canDelete = s.user === DM.uid || isSiteAdmin();
      const bars = active.map((_, i) => `<span class="story-progress"><i style="width:${i < index ? '100%' : i === index ? Math.min(100, tick * 20) + '%' : '0%'}"></i></span>`).join('');
      ov.innerHTML = `<div class="story-view-card"><div class="story-progress-row">${bars}</div><header class="story-view-head"><div class="story-view-avatar">${esc(c?.icon || (u?.displayName || '?')[0] || '⭕')}</div><div><b>${esc(author)}</b><small>${L('Läuft ab in', 'Expires in')} ${timeLabel}</small></div><button class="story-close" aria-label="${L('Schließen','Close')}">×</button></header><button class="story-nav story-prev" aria-label="${L('Zurück','Previous')}">‹</button><div class="story-view-content">${s.image ? `<img src="${esc(s.image)}" alt="">` : ''}${s.video && /^https?:\/\//i.test(s.video) ? `<a class="video-link" target="_blank" rel="noopener noreferrer" href="${esc(s.video)}">▶ ${L('Video öffnen', 'Open video')}</a>` : ''}${s.text ? `<p>${renderMentions(s.text)}</p>` : ''}${s.channel ? `<button class="btn sm primary story-channel-go" data-channel="${esc(s.channel)}">${L('Zum Kanal', 'Go to channel')}</button>` : ''}</div><button class="story-nav story-next" aria-label="${L('Weiter','Next')}">›</button><footer class="story-view-footer"><button class="btn sm ${liked ? 'primary' : ''}" data-story-like="${esc(s.id)}">${liked ? '❤️' : '♡'} ${s.likes?.length || 0}</button><form class="story-reply-form"><input name="reply" maxlength="500" placeholder="${L('Antwort senden …','Send a reply …')}"><button class="btn sm primary">➤</button></form>${canDelete ? `<button class="btn danger story-delete" data-story-delete="${esc(s.id)}">🗑️ ${L('Story vorzeitig löschen','Delete story early')}</button>` : ''}</footer></div>`;
      const seen = readSeen(); if (!seen.includes(s.id)) { seen.push(s.id); try { localStorage.setItem('dm_story_seen_' + DM.uid, JSON.stringify(seen.slice(-500))); } catch (_) { } }
      ov.querySelector('.story-close').onclick = stop; ov.querySelector('.story-prev').onclick = () => change(-1); ov.querySelector('.story-next').onclick = () => change(1);
      ov.querySelector('[data-story-like]')?.addEventListener('click', async () => { const cur = db.get('stories', s.id); if (!cur) return; const likes = cur.likes || [], next = likes.includes(DM.uid) ? likes.filter(id => id !== DM.uid) : [...likes, DM.uid]; await db.update('stories', s.id, { likes: next }); draw(); });
      ov.querySelector('.story-delete')?.addEventListener('click', () => removeStory(s.id));
      ov.querySelector('.story-reply-form')?.addEventListener('submit', async ev => { ev.preventDefault(); const text = ev.currentTarget.elements.reply.value.trim(); if (!text) return; await db.set('storyReplies', DM.rid(), { story: s.id, user: DM.uid, text: text.slice(0, 500), created: Date.now() }); ui.toast(L('Antwort gesendet.', 'Reply sent.')); ev.currentTarget.reset(); });
      ov.querySelector('[data-channel]')?.addEventListener('click', ev => { ev.preventDefault(); stop(); S.channel = s.channel; DM.chat.showArea('channels'); });
      ov.querySelectorAll('.story-view-content a[data-channel]').forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); const id = a.dataset.channel; stop(); S.channel = id; DM.chat.showArea('channels'); }));
    };
    ov.addEventListener('click', e => { if (e.target === ov) stop(); });
    document.addEventListener('keydown', function key(e) { if (closed) { document.removeEventListener('keydown', key); return; } if (e.key === 'Escape') stop(); if (e.key === 'ArrowRight') change(1); if (e.key === 'ArrowLeft') change(-1); });
    draw(); timer = setInterval(() => { if (closed) return; tick++; const fill = ov.querySelector('.story-progress-row .story-progress:nth-child(' + (index + 1) + ') i'); if (fill) fill.style.width = Math.min(100, tick * 20) + '%'; if (tick >= 5) change(1); }, 1000);
  }
  async function newStory() {
    if (isMuted()) return ui.toast(L('Du bist vorübergehend stummgeschaltet.', 'You are temporarily muted.'));
    let image = '';
    const durations = [['1',L('1 Stunde','1 hour')],['6',L('6 Stunden','6 hours')],['12',L('12 Stunden','12 hours')],['24',L('24 Stunden','24 hours')],['48',L('48 Stunden','48 hours')],['168',L('7 Tage','7 days')]];
    const r = await ui.open({ title: L('Story erstellen', 'Create story'), wide: true, html: `<label>${L('Text und @kanalname-Verlinkungen', 'Text and @channel mentions')}<textarea name="text" rows="4" maxlength="1500" placeholder="@mein.kanal"></textarea></label><label>${L('Bild (optional)', 'Image (optional)')}<input id="storyFile" type="file" accept="image/*"><input name="image" type="hidden"></label><label>${L('Laufzeit', 'Duration')}<select name="hours">${durations.map(([v,l])=>`<option value="${v}" ${v==='24'?'selected':''}>${l}</option>`).join('')}</select></label>`, actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, { id: 'ok', label: L('Veröffentlichen', 'Publish'), cls: 'primary', validate: v => hasInvalidAt(v.text) ? L('Ungültiger @Kanalname. Erlaubt: a-z, A-Z, 0-9, _, -, .', 'Invalid @channel name. Allowed: a-z, A-Z, 0-9, _, -, .') : (v.text.trim() || v.image ? '' : L('Story braucht Text oder Bild.', 'Story needs text or an image.')) }], mount: body => { body.querySelector('#storyFile').onchange = async e => { try { image = await ui.compressImage(e.target.files[0]); body.querySelector('[name=image]').value = image; } catch (x) { ui.toast(x.message || String(x)); } }; } });
    if (r && r.action === 'ok') await db.set('stories', DM.rid(), { user: DM.uid, text: r.values.text.trim(), image: r.values.image, channels: mentionIds(r.values.text), created: Date.now(), expiresAt: Date.now() + Number(r.values.hours) * 3600000 });
  }
  function hasInvalidAt(text) { return [...String(text || '').matchAll(/@([^\s]+)/g)].some(x => !DM.HRE.test(x[1])); }
  function mentionIds(text) { const out = []; String(text || '').replace(/@([a-zA-Z0-9_.-]{3,20})/g, (_, h) => { const c = db.all('channels').find(x => x.handle === DM.norm(h)); if (c) out.push(c.id); return _; }); return [...new Set(out)]; }
  function renderMentions(text) { return esc(text).replace(/@([a-zA-Z0-9_.-]{3,20})/g, (all, h) => { const c = db.all('channels').find(x => x.handle === DM.norm(h)); return c ? `<a href="#" data-channel="${esc(c.id)}">@${esc(c.handle)}</a>` : all; }); }

  S.adminReportsHtml = () => {
    const reports = db.all('channelReports').filter(r => r.status === 'open').sort((a, b) => b.created - a.created);
    if (!reports.length) return `<div class="empty">${L('Keine offenen Kanal-Meldungen.', 'No open channel reports.')}</div>`;
    return reports.map(r => { const c = getChannel(r.channel), who = db.get('users', r.user); return `<article class="row-card ticket-open"><div class="rc-main"><b>${esc(r.reason)}</b> · ${ui.fmt(r.created)}<p>${esc(r.text || '')}</p>${r.reply ? `<div class="fb-reply">${esc(r.reply)}</div>` : ''}<small>${esc(c ? c.name + ' @' + c.handle : r.channel)} · ${esc(who ? who.displayName : '')}${r.type === 'post' ? ' · ' + L('Beitrag', 'Post') : ''}</small></div><div class="rc-act"><button class="btn sm primary" data-a="ranswer" data-id="${esc(r.id)}">${L('Antworten', 'Reply')}</button><button class="btn sm" data-a="rresolve" data-id="${esc(r.id)}">${L('Erledigt', 'Resolve')}</button><button class="btn sm danger" data-a="rblock" data-id="${esc(r.id)}">${L('Kanal sperren', 'Block channel')}</button><button class="btn sm danger" data-a="rdelete" data-id="${esc(r.id)}">${L('Kanal löschen', 'Delete channel')}</button></div></article>`; }).join('');
  };
  setInterval(() => { if (DM.chat && DM.chat.area === 'stories' && !document.hidden) S.render('stories'); }, 60000);
})();
