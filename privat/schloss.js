// Entschlüsselt den privaten Bereich im Browser. Ohne das richtige Passwort sind die Dateien in d/ unlesbar.
(() => {
  const $ = i => document.getElementById(i), form = $('form'), feld = $('passwort'), knopf = $('auf'), info = $('info');
  const aus64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hole = async p => { const r = await fetch(p); if (!r.ok) throw Error(p + ' ' + r.status); return r };

  async function schluessel(wort, s) {
    const roh = await crypto.subtle.importKey('raw', new TextEncoder().encode(wort.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: aus64(s.salz), iterations: s.runden }, roh, 512);
    return crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['decrypt']);
  }
  const inhalt = k => crypto.subtle.importKey('raw', aus64(k), 'AES-GCM', false, ['decrypt']);
  const auf = (key, b) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12));
  const entpacken = b => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')));

  // Vollbild: geht beim ersten Klick von selbst an, danach über den Knopf oben rechts
  function vollbild() {
    const w = document.documentElement, geht = (document.fullscreenEnabled || document.webkitFullscreenEnabled) && (w.requestFullscreen || w.webkitRequestFullscreen);
    const app = navigator.standalone || matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches;
    if (!geht || app) return;
    const ist = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const an = () => { try { geht.call(w, { navigationUI: 'hide' })?.catch?.(() => {}) } catch {} };
    const aus = () => (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    const k = document.createElement('button'), svg = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block"><path d="${d}"/></svg>`;
    const zeigen = () => {
      const en = w.lang === 'en', t = ist() ? (en ? 'Exit full screen' : 'Vollbild beenden') : (en ? 'Full screen' : 'Vollbild');
      k.title = t; k.setAttribute('aria-label', t);
      k.innerHTML = svg(ist() ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5');
    };
    k.type = 'button'; k.onclick = e => { e.stopPropagation(); removeEventListener('click', erst); k.blur(); ist() ? aus() : an() };
    const erst = e => { if (e.target.closest?.('input,select,label')) return; removeEventListener('click', erst); if (!ist()) an() };
    addEventListener('click', erst);
    for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, zeigen);
    new MutationObserver(zeigen).observe(w, { attributes: true, attributeFilter: ['lang'] });
    zeigen(); document.getElementById('menu')?.append(k);
  }

  function starten(kern) {
    const echt = window.fetch.bind(window), basis = new URL('./', location.href).href, bilder = {};
    const name = u => { const h = new URL(u, basis).href; return h.startsWith(basis) ? h.slice(basis.length) : '' };
    for (const n in kern.bilder) bilder[n] = URL.createObjectURL(new Blob([aus64(kern.bilder[n])], { type: 'image/webp' }));
    window.PRIVAT = { bild: n => bilder[n] };
    // Dateien des Spiels kommen entschlüsselt, alles andere läuft normal weiter
    window.fetch = async (u, o) => {
      const n = name(u instanceof Request ? u.url : u);
      if (n in kern.texte) return new Response(kern.texte[n]);
      if (!(n in kern.dateien)) return echt(u, o);
      const [id, k] = kern.dateien[n], r = await echt(new URL('d/' + id, basis));
      return r.ok ? entpacken(await auf(await inhalt(k), await r.arrayBuffer())) : r;
    };
    const X = window.XMLHttpRequest;
    window.XMLHttpRequest = class extends X {
      open(m, u, ...r) { this.eigen = kern.texte[name(u)]; if (this.eigen === undefined) super.open(m, u, ...r) }
      send(b) { if (this.eigen === undefined) super.send(b) }
      get status() { return this.eigen === undefined ? super.status : 200 }
      get responseText() { return this.eigen === undefined ? super.responseText : this.eigen }
    };
    // Spielstand als Datei: normaler Download
    window.claude = { use: async () => ({ save: async ({ filename, data }) => {
      const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    } }) };
    document.open(); document.write(kern.html); document.close();
    vollbild();
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!feld.value) return feld.focus();
    knopf.disabled = true; info.textContent = 'Wird geöffnet …';
    try {
      if (!window.DecompressionStream || !crypto.subtle) throw Error('alt');
      const s = await (await fetch('schloss.json', { cache: 'no-cache' })).json(), key = await schluessel(feld.value, s);
      let geheim;
      try { geheim = await auf(key, aus64(s.geheim).buffer) } catch { info.textContent = 'Das Passwort stimmt nicht.'; feld.select(); return }
      info.textContent = 'Wird geladen …';
      // Das Passwort öffnet den privaten Schlüssel, dieser den Schlüssel zum Kern des Spiels
      const rsa = await crypto.subtle.importKey('pkcs8', geheim, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
      const [id, k] = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt('RSA-OAEP', rsa, aus64(s.start))));
      starten(await entpacken(await auf(await inhalt(k), await (await hole('d/' + id)).arrayBuffer())).json());
    } catch (f) {
      info.textContent = f.message === 'alt' ? 'Dein Browser ist dafür leider zu alt. Bitte aktualisiere ihn.' : 'Das Laden hat nicht geklappt. Bitte versuche es noch einmal.';
    } finally { knopf.disabled = false }
  });
})();
