// Verschlüsselt ein Spiel (index.html + Dateien) für den privaten Bereich.
// Aufruf: PASSWORT=… node werkzeug/privat-bauen.mjs <Spielordner> <node_modules-Ordner>
// Der Spielordner gehört NICHT in dieses öffentliche Repository, das Passwort auch nicht.
// node_modules braucht: three@0.160.0 @fontsource/alegreya-sans @fontsource/vollkorn
import { readFileSync as lies, writeFileSync, readdirSync, statSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { pbkdf2Sync, createHmac, createCipheriv, randomBytes } from 'node:crypto';

const [spiel, module] = process.argv.slice(2), passwort = process.env.PASSWORT;
if (!spiel || !module || !passwort) throw Error('Spielordner, node_modules und PASSWORT angeben');
const ziel = join(dirname(fileURLToPath(import.meta.url)), '../privat'), daten = join(ziel, 'd'), schloss = join(ziel, 'schloss.json');
const RUNDEN = 1000000;

// Gleiches Passwort: Salz behalten, damit unveränderte Dateien gleich bleiben und Git klein bleibt
const ableiten = salz => { const k = pbkdf2Sync(passwort.normalize('NFC'), salz, RUNDEN, 64, 'sha256'); return { aes: k.subarray(0, 32), mac: k.subarray(32) } };
const zu = (k, b) => { const iv = createHmac('sha256', k.mac).update('iv').update(b).digest().subarray(0, 12), c = createCipheriv('aes-256-gcm', k.aes, iv); return Buffer.concat([iv, c.update(b), c.final(), c.getAuthTag()]) };
let salz = randomBytes(16), k = ableiten(salz);
if (existsSync(schloss)) {
  const alt = JSON.parse(lies(schloss, 'utf8')), s = Buffer.from(alt.salz, 'base64'), q = ableiten(s);
  if (alt.runden === RUNDEN && createHmac('sha256', q.mac).update('probe').digest('hex') === alt.probe) { salz = s; k = q; }
}

const alle = (d, p = '') => readdirSync(join(d, p)).flatMap(n => { const q = p ? p + '/' + n : n; return statSync(join(d, q)).isDirectory() ? alle(d, q) : [q] });
const b64 = p => lies(p).toString('base64'), script = s => '<script>' + s.replace(/<\/(script)/gi, '<\\/$1') + '\n</script>';
const einmal = (t, a, b) => { if (t.split(a).length !== 2) throw Error('Stelle nicht eindeutig gefunden: ' + a); return t.replace(a, () => b) };

// Schriften und three.js liegen bei: kein Aufruf bei Google oder anderen Servern
const schrift = (fam, ordner, w, stil, satz, bereich) => `@font-face{font-family:"${fam}";font-weight:${w};font-style:${stil};font-display:swap;src:url(data:font/woff2;base64,${b64(join(module, '@fontsource', ordner, 'files', `${ordner}-${satz}-${w}-${stil}.woff2`))}) format("woff2");unicode-range:${bereich}}`;
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const css = '/* Alegreya Sans, Vollkorn: SIL Open Font License 1.1 */' + [['Alegreya Sans', 'alegreya-sans', 400, 'normal'], ['Alegreya Sans', 'alegreya-sans', 500, 'normal'], ['Alegreya Sans', 'alegreya-sans', 700, 'normal'], ['Vollkorn', 'vollkorn', 400, 'italic'], ['Vollkorn', 'vollkorn', 500, 'normal'], ['Vollkorn', 'vollkorn', 700, 'normal']].map(a => schrift(...a, 'latin', LATIN)).join('');

const namen = alle(spiel), text = p => lies(join(spiel, p), 'utf8'), kern = { texte: {}, bilder: {}, dateien: {} }, eingebaut = new Set(['index.html']);
let html = text('index.html');
html = html.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>/, () => `<style>${css}</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, s) => {
  if (s.includes('/three@')) return script(lies(join(module, 'three/build/three.min.js'), 'utf8'));
  let js = text(s); eingebaut.add(s);
  // Vorschaubilder kommen aus dem entschlüsselten Speicher
  if (js.includes('url(kleid/vorschau_')) js = einmal(js, 'url(kleid/vorschau_${x}.webp)', "url(${PRIVAT.bild('kleid/vorschau_'+x+'.webp')})");
  return script(js);
});
if (/<(script|link|img)[^>]+(src|href)="(?!data:)/.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''))) throw Error('Es gibt noch einen Verweis auf eine äußere Datei');
kern.html = html;

rmSync(daten, { recursive: true, force: true }); mkdirSync(daten, { recursive: true });
const ablegen = (name, b) => { const c = zu(k, gzipSync(b, { level: 9 })), id = createHmac('sha256', k.mac).update(name + '\0').update(c).digest('hex').slice(0, 24); writeFileSync(join(daten, id), c); return id };
for (const n of namen) {
  if (eingebaut.has(n)) continue;
  if (n.startsWith('texte/')) kern.texte[n] = text(n);
  else if (n.endsWith('.webp')) kern.bilder[n] = b64(join(spiel, n));
  else kern.dateien[n] = ablegen(n, lies(join(spiel, n)));
}
const start = ablegen('kern', Buffer.from(JSON.stringify(kern)));
writeFileSync(schloss, JSON.stringify({ salz: salz.toString('base64'), runden: RUNDEN, probe: createHmac('sha256', k.mac).update('probe').digest('hex'), start: zu(k, Buffer.from(start)).toString('base64') }) + '\n');
console.log(`${Object.keys(kern.dateien).length + 1} verschlüsselte Dateien geschrieben`);
