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
  const auf = (key, b) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12));
  const entpacken = b => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')));

  function starten(kern, key) {
    const echt = window.fetch.bind(window), basis = new URL('./', location.href).href, bilder = {};
    const name = u => { const h = new URL(u, basis).href; return h.startsWith(basis) ? h.slice(basis.length) : '' };
    for (const n in kern.bilder) bilder[n] = URL.createObjectURL(new Blob([aus64(kern.bilder[n])], { type: 'image/webp' }));
    window.PRIVAT = { bild: n => bilder[n] };
    // Dateien des Spiels kommen entschlüsselt, alles andere läuft normal weiter
    window.fetch = async (u, o) => {
      const n = name(u instanceof Request ? u.url : u);
      if (n in kern.texte) return new Response(kern.texte[n]);
      if (!(n in kern.dateien)) return echt(u, o);
      const r = await echt(new URL('d/' + kern.dateien[n], basis));
      return r.ok ? entpacken(await auf(key, await r.arrayBuffer())) : r;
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
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!feld.value) return feld.focus();
    knopf.disabled = true; info.textContent = 'Wird geöffnet …';
    try {
      if (!window.DecompressionStream || !crypto.subtle) throw Error('alt');
      const s = await (await fetch('schloss.json', { cache: 'no-cache' })).json(), key = await schluessel(feld.value, s);
      let start;
      try { start = new TextDecoder().decode(await auf(key, aus64(s.start).buffer)) } catch { info.textContent = 'Das Passwort stimmt nicht.'; feld.select(); return }
      info.textContent = 'Wird geladen …';
      starten(await entpacken(await auf(key, await (await hole('d/' + start)).arrayBuffer())).json(), key);
    } catch (f) {
      info.textContent = f.message === 'alt' ? 'Dein Browser ist dafür leider zu alt. Bitte aktualisiere ihn.' : 'Das Laden hat nicht geklappt. Bitte versuche es noch einmal.';
    } finally { knopf.disabled = false }
  });
})();
