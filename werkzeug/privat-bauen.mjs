// Verschlüsselt ein Spiel (index.html + Dateien) für den privaten Bereich.
// Aufruf: node werkzeug/privat-bauen.mjs <Spielordner> <node_modules-Ordner>
// Das Passwort wird dafür NICHT gebraucht: verschlüsselt wird mit dem öffentlichen Schlüssel aus schloss.json.
// Der private Schlüssel liegt dort nur mit dem Passwort verschlüsselt (erzeugt mit werkzeug/schluessel.html).
// Der Spielordner gehört NICHT in dieses öffentliche Repository.
// node_modules braucht: three@0.160.0 @fontsource/alegreya-sans @fontsource/vollkorn
import { readFileSync as lies, writeFileSync, readdirSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createHash, createCipheriv, createPublicKey, publicEncrypt, constants, randomBytes } from 'node:crypto';

const [spiel, module] = process.argv.slice(2);
if (!spiel || !module) throw Error('Spielordner und node_modules angeben');
const ziel = join(dirname(fileURLToPath(import.meta.url)), '../privat'), daten = join(ziel, 'd'), schloss = join(ziel, 'schloss.json');
const s = JSON.parse(lies(schloss, 'utf8'));
if (!s.oeffentlich) throw Error('In schloss.json fehlt der öffentliche Schlüssel');

// Jede Datei bekommt einen Schlüssel aus ihrem Inhalt: Unveränderte Dateien bleiben gleich und Git bleibt klein.
// Der Kern enthält diese Schlüssel und bekommt selbst jedes Mal einen neuen, zufälligen.
const sha = b => createHash('sha256').update(b).digest();
const zu = (k, b) => { const iv = k.zufall ? randomBytes(12) : Buffer.alloc(12), c = createCipheriv('aes-256-gcm', k.aes, iv); return Buffer.concat([iv, c.update(b), c.final(), c.getAuthTag()]) };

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
const ablegen = (b, zufall) => {
  const z = gzipSync(b, { level: 9 }), aes = zufall ? randomBytes(32) : sha(z), c = zu({ aes, zufall }, z), id = sha(c).toString('hex').slice(0, 24);
  writeFileSync(join(daten, id), c); return [id, aes.toString('base64')];
};
for (const n of namen) {
  if (eingebaut.has(n)) continue;
  if (n.startsWith('texte/')) kern.texte[n] = text(n);
  else if (n.endsWith('.webp')) kern.bilder[n] = b64(join(spiel, n));
  else kern.dateien[n] = ablegen(lies(join(spiel, n)));
}
const start = ablegen(Buffer.from(JSON.stringify(kern)), true);
s.start = publicEncrypt({ key: createPublicKey({ key: Buffer.from(s.oeffentlich, 'base64'), format: 'der', type: 'spki' }), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(JSON.stringify(start))).toString('base64');
writeFileSync(schloss, JSON.stringify(s) + '\n');
console.log(`${Object.keys(kern.dateien).length + 1} verschlüsselte Dateien geschrieben`);
