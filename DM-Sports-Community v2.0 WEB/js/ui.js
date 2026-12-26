/* ===== UI-Helfer, Einstellungen, Sprache, Dialoge, Netzwerk-Check ===== */
(function () {
  const SKEY = 'dm_settings';
  const defaults = { theme: 'neon', mode: 'dark', size: 'm', lang: 'de', sound: true, suggestions: true };
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch (e) { }
  DM.settings = Object.assign({}, defaults, saved);
  const L = DM.L = (de, en) => DM.settings.lang === 'en' ? en : de;
  const $ = id => document.getElementById(id);
  const ui = DM.ui = {};

  ui.apply = () => {
    const s = DM.settings, h = document.documentElement;
    h.dataset.theme = s.theme; h.dataset.mode = s.mode; h.dataset.size = s.size; h.lang = s.lang;
  };
  ui.save = patch => {
    Object.assign(DM.settings, patch);
    localStorage.setItem(SKEY, JSON.stringify(DM.settings));
    ui.apply();
    if (patch.sound !== undefined && DM.me && DM.me.sound !== patch.sound) DM.db.update('users', DM.uid, { sound: patch.sound });
    if (patch.suggestions !== undefined && DM.chat && DM.chat.renderSuggestions) DM.chat.renderSuggestions();
    if (patch.lang) DM.rerender && DM.rerender();
  };
  ui.cycleTheme = () => {
    const o = ['neon', 'pink', 'purple']; ui.save({ theme: o[(o.indexOf(DM.settings.theme) + 1) % o.length] });
  };
  ui.fmt = ts => new Date(ts).toLocaleString(DM.settings.lang === 'en' ? 'en-GB' : 'de-DE', { dateStyle: 'short', timeStyle: 'short' });

  ui.toast = msg => {
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
    $('toasts').append(d); setTimeout(() => d.remove(), 3800);
  };
  let ac;
  ui.beep = () => {
    if (!DM.settings.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.connect(g); g.connect(ac.destination); o.frequency.value = 880;
      g.gain.setValueAtTime(.08, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .25);
      o.start(); o.stop(ac.currentTime + .25);
    } catch (e) { }
  };
  ui.copy = async t => {
    try { await navigator.clipboard.writeText(t); } catch (e) {
      const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select();
      try { document.execCommand('copy'); } catch (_) { } a.remove();
    }
    ui.toast(L('Kopiert!', 'Copied!'));
  };
  ui.avatar = (o, sz = 36) => {
    const n = (o && (o.displayName || o.name)) || '?';
    const st = `width:${sz}px;height:${sz}px;font-size:${Math.round(sz * .45)}px`;
    return o && o.avatar ? `<img class="av" style="${st}" src="${DM.esc(o.avatar)}" alt="">` : `<span class="av" style="${st}">${DM.esc(n[0].toUpperCase())}</span>`;
  };
  ui.compressImage = file => new Promise((resolve, reject) => {
    if (!file || !/^image\//i.test(file.type)) return reject(new Error(L('Bitte eine Bilddatei auswählen.', 'Choose an image file.')));
    const r = new FileReader();
    r.onerror = () => reject(new Error(L('Bild konnte nicht gelesen werden.', 'Could not read image.')));
    r.onload = () => {
      const im = new Image();
      im.onerror = () => reject(new Error(L('Bildformat wird nicht unterstützt.', 'Unsupported image format.')));
      im.onload = () => {
        const c = document.createElement('canvas'), maxSide = 1200, scale = Math.min(1, maxSide / Math.max(im.width, im.height));
        c.width = Math.max(1, Math.round(im.width * scale)); c.height = Math.max(1, Math.round(im.height * scale));
        const ctx = c.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(im, 0, 0, c.width, c.height);
        let quality = .76, data = c.toDataURL('image/jpeg', quality);
        while (data.length > 600000 && (quality > .4 || Math.max(c.width, c.height) > 400)) {
          if (quality > .4) quality -= .08;
          else {
            const nw = Math.max(1, Math.round(c.width * .82)), nh = Math.max(1, Math.round(c.height * .82));
            const small = document.createElement('canvas'); small.width = nw; small.height = nh;
            small.getContext('2d').drawImage(c, 0, 0, nw, nh); c.width = nw; c.height = nh;
            c.getContext('2d').drawImage(small, 0, 0); quality = .65;
          }
          data = c.toDataURL('image/jpeg', quality);
        }
        if (data.length > 600000) return reject(new Error(L('Das Bild ist zu groß zum Speichern. Bitte ein kleineres Bild wählen.', 'Image is too large to store. Choose a smaller image.')));
        resolve(data);
      };
      im.src = r.result;
    };
    r.readAsDataURL(file);
  });
  ui.pickImage = (file, cb) => ui.compressImage(file).then(cb).catch(e => ui.toast(e.message));

  // Generischer Dialog → Promise({action, values}) | null
  ui.open = function (o) {
    return new Promise(res => {
      const ov = document.createElement('div'); ov.className = 'overlay';
      ov.innerHTML = `<div class="dlg ${o.wide ? 'wide' : ''}"><h3>${o.title || ''}</h3><div class="body">${o.html || ''}</div><div class="err"></div><div class="acts"></div></div>`;
      const dlg = ov.firstChild, body = dlg.querySelector('.body'), err = dlg.querySelector('.err'), acts = dlg.querySelector('.acts');
      let done = false;
      const close = r => { if (done) return; done = true; ov.remove(); res(r || null); };
      const vals = () => { const v = {}; body.querySelectorAll('[name]').forEach(e => v[e.name] = e.type === 'checkbox' ? e.checked : e.value); return v; };
      (o.actions || []).forEach(a => {
        const b = document.createElement('button'); b.className = 'btn ' + (a.cls || ''); b.textContent = a.label;
        b.onclick = async () => {
          const v = vals();
          if (a.validate) { const m = await a.validate(v); if (m) { err.textContent = m; return; } }
          close({ action: a.id, values: v });
        };
        acts.append(b);
      });
      if (o.dismiss !== false) {
        ov.addEventListener('mousedown', e => { if (e.target === ov) close(null); });
        const x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.onclick = () => close(null); dlg.append(x);
      }
      $('modalRoot').append(ov);
      o.mount && o.mount(body, close, err);
    });
  };
  ui.confirm = async (msg, ok) => {
    const r = await ui.open({ title: L('Bestätigen', 'Confirm'), html: `<p>${msg}</p>`, actions: [{ id: 'n', label: L('Abbrechen', 'Cancel') }, { id: 'y', label: ok || 'OK', cls: 'primary' }] });
    return !!(r && r.action === 'y');
  };
  // Pflicht-Grund-Dialog (optional mit Tagen)
  ui.reason = async (title, days) => {
    const r = await ui.open({
      title: DM.esc(title),
      html: (days ? `<label>${L('Dauer (Tage)', 'Duration (days)')}<input name="days" type="number" min="1" value="7"></label>` : '') +
        `<label>${L('Grund (Pflichtfeld)', 'Reason (required)')}<textarea name="reason" rows="3" maxlength="300"></textarea></label>`,
      actions: [{ id: 'x', label: L('Abbrechen', 'Cancel') }, {
        id: 'ok', label: 'OK', cls: 'danger', validate: v => {
          if (!v.reason.trim()) return L('Grund ist Pflicht!', 'Reason is required!');
          if (days && !(parseInt(v.days) >= 1)) return L('Ungültige Tage', 'Invalid days');
        }
      }]
    });
    return r && r.action === 'ok' ? { reason: r.values.reason.trim(), days: parseInt(r.values.days) } : null;
  };

  ui.settings = () => ui.open({
    title: L('Einstellungen', 'Settings'),
    actions: [{ id: 'c', label: 'OK', cls: 'primary' }],
    mount: body => {
      const seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-k="${k}" data-v="${v}" class="${String(DM.settings[k]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      const draw = () => {
        body.innerHTML = `
        <div class="set"><b>Design</b>${seg('theme', [['neon', 'Neon Grün/Blau'], ['pink', 'Neon Rosa'], ['purple', 'Dunkel Lila']])}</div>
        <div class="set"><b>${L('Modus', 'Mode')}</b>${seg('mode', [['dark', L('Dunkel', 'Dark')], ['light', L('Hell', 'Light')]])}</div>
        <div class="set"><b>${L('Schriftgröße', 'Font size')}</b>${seg('size', [['s', L('Klein', 'Small')], ['m', L('Mittel', 'Medium')], ['l', L('Groß', 'Large')]])}</div>
        <div class="set"><b>${L('Sprache', 'Language')}</b>${seg('lang', [['de', 'DE'], ['en', 'EN']])}</div>
        <div class="set"><b>Sound</b>${seg('sound', [['true', L('An', 'On')], ['false', L('Aus', 'Off')]])}</div>
        <div class="set"><b>${L('Schreibvorschläge', 'Writing suggestions')}</b>${seg('suggestions', [['true', L('An', 'On')], ['false', L('Aus', 'Off')]])}</div>`;
        body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
          let v = b.dataset.v; if (['sound', 'suggestions'].includes(b.dataset.k)) v = v === 'true';
          ui.save({ [b.dataset.k]: v }); draw();
        });
        if (DM.feedback && DM.uid) DM.feedback.renderSettings(body);
        if (DM.watermark && DM.uid) DM.watermark.renderSettings(body);
      };
      draw();
    }
  });

  // Internet-Check: navigator.onLine + Ping
  ui.initNet = () => {
    const el = $('offline');
    const set = ok => el.classList.toggle('show', !ok);
    const ping = async () => {
      if (!navigator.onLine) return set(false);
      let ok = false;
      for (const u of ['https://www.gstatic.com/generate_204', 'https://www.cloudflare.com/cdn-cgi/trace']) {
        try {
          const c = new AbortController(), t = setTimeout(() => c.abort(), 4000);
          await fetch(u + '?_=' + Date.now(), { mode: 'no-cors', cache: 'no-store', signal: c.signal });
          clearTimeout(t); ok = true; break;
        } catch (e) { }
      }
      set(ok);
    };
    addEventListener('online', ping); addEventListener('offline', () => set(false));
    ping(); setInterval(ping, 5000);
  };
})();
