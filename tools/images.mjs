// Downloads small wiki thumbnails named in the vault into data/img and writes data/images.json (key -> data URI).
// The artwork belongs to Onett / the game; it is for personal use and is left out of the shareable build.
// Re-running only fetches what is missing.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), V = process.argv[2] || path.join(here, '..', '..', 'Bee Swarm Simulator Vault'), OUT = path.join(here, '..', 'data', 'img');
const G = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'game.json'), 'utf8'));
const pid = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(V, '04 Indexes', 'pages.json'), 'utf8')).map(p => [p.title, p.pageid]));
const raw = t => { const f = path.join(V, '90 Source', 'wikitext', pid[t] + '-main.wiki'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
const url = n => { n = n.replace(/^File:/i, '').trim().replace(/ /g, '_'); n = n[0].toUpperCase() + n.slice(1); const h = crypto.createHash('md5').update(n).digest('hex'); return `https://static.wikia.nocookie.net/bee-swarm-simulator/images/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(n)}/revision/latest/scale-to-width-down/96`; };
const face = b => raw(b).split('\n').map(l => l.match(/^\s*(?:File:)?([^|\]]+\.(?:png|jpe?g|webp))\s*\|\s*(.*)$/i)).filter(m => m && /face/i.test(m[2]) && !/original|old|beta|hive slot|canceled|cancelled|sticker|unused/i.test(m[2])).map(m => m[1]);
const want = {};
for (const [b, v] of Object.entries(G.bees)) want['face:' + b] = [...face(b), b.replace(/ Bee$/, '') + 'Face.png', b.replace(/ /g, '') + 'Face.png', b.replace(/ Bee$/, '') + 'FaceOutline.png', b.replace(/ Bee$/, '') + ' Face.png'];
for (const [b, v] of Object.entries(G.bees)) { want['bee:' + b] = [v.img, b + '.png']; want['gbee:' + b] = [v.gimg]; }
const SPECIAL = { Honey: ['Honey.png', 'HoneyIcon.png'], 'Royal Jelly': ['RJ.png'], 'Star Jelly': ['StarJelly.png', 'Star Jelly.png'], Gumdrops: ['Gumdrops icon.png', 'Gumdrops.png'] };
for (const [n, it] of Object.entries(G.items)) want['item:' + n] = [...(SPECIAL[n] || []), n + '.png', it.img, n.replace(/ /g, '') + '.png', n.replace(/s$/, '') + '.png'];
want['item:Honey'] = SPECIAL.Honey;
for (const [n, e] of Object.entries(G.equipment)) want['gear:' + n] = [n.replace(/[ .]/g, '') + 'Icon.png', e.img, n + '.png', n.replace(/ /g, '') + '.png'];
for (const t of ['Bronze', 'Silver', 'Gold', 'Diamond', 'Supreme']) for (const k of ['Star', 'Ant', 'Stick Bug']) want[`amulet:${t} ${k} Amulet`] = [`${t} ${k} Amulet.png`, ...(k === 'Star' ? [`${t} star.png`, `${t}icon.png`] : [])];
for (const k of ['Moon Amulet', 'King Beetle Amulet', 'Shell Amulet', 'Cog Amulet']) want['amulet:' + k] = [k + '.png', k.replace(/ /g, '') + '.png'];
for (const n of [...new Set(G.quests.map(q => q.npc))]) { const m = raw(n).match(/\|\s*image1?\s*=\s*([^\n|}]+)/i); want['npc:' + n] = [m && m[1], n + '.png'].filter(Boolean); }
fs.mkdirSync(OUT, { recursive: true });
const slug = k => crypto.createHash('md5').update(k).digest('hex').slice(0, 12), manifest = path.join(OUT, 'manifest.json'), M = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
const todo = Object.keys(want).filter(k => !M[k]); let ok = 0; const miss = [];
async function one(k) {
  for (const c of [...new Set(want[k].filter(Boolean))]) {
    if (!/\.(png|jpe?g|webp)$/i.test(c)) continue;
    const r = await fetch(url(c), { signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (r && (r.status === 403 || r.status === 429)) throw new Error('host refused: ' + r.status);
    const type = r?.headers.get('content-type') || '';
    if (!r?.ok || !/^image\/(webp|png|jpeg)/.test(type)) continue;
    const b = Buffer.from(await r.arrayBuffer()); if (b.length < 100 || b.length > 60000) continue;
    const f = slug(k) + '.' + type.split('/')[1].split(';')[0]; fs.writeFileSync(path.join(OUT, f), b); M[k] = { f, src: c }; ok++; return;
  }
  miss.push(k);
}
for (let i = 0; i < todo.length; i += 6) { await Promise.all(todo.slice(i, i + 6).map(one)); }
fs.writeFileSync(manifest, JSON.stringify(M, null, 1));
const out = {}; for (const [k, v] of Object.entries(M)) if (want[k]) out[k] = `data:image/${v.f.split('.').pop()};base64,` + fs.readFileSync(path.join(OUT, v.f)).toString('base64');
fs.writeFileSync(path.join(here, '..', 'data', 'images.json'), JSON.stringify(out));
console.log('fetched', ok, 'have', Object.keys(out).length, 'of', Object.keys(want).length, 'bytes', JSON.stringify(out).length); console.log('missing', miss.join(', '));
