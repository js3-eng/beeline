// Independent check: compares data/game.json (parsed from wikitext) with the vault's separately rendered plain text.
// Usage: node tools/audit.mjs [vault]   Exit code 1 if anything disagrees.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), V = process.argv[2] || path.join(here, '..', '..', 'Bee Swarm Simulator Vault');
const G = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'game.json'), 'utf8'));
const pid = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(V, '04 Indexes', 'pages.json'), 'utf8')).map(p => [p.title, p.pageid]));
const norm = s => s.toLowerCase().replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ').replace(/ ([.,;:)])/g, '$1').replace(/\( /g, '(').trim();
const text = {}; const T = t => text[t] ??= (() => { const f = path.join(V, '90 Source', 'plaintext', pid[t] + '.txt'); return fs.existsSync(f) ? norm(fs.readFileSync(f, 'utf8')) : ''; })();
const abbr = n => { for (const [d, s] of [[1e12, 't'], [1e9, 'b'], [1e6, 'm']]) if (n >= d) return [+(n / d).toFixed(3) + s, +(n / d).toFixed(2) + s, +(n / d).toFixed(1) + s]; return []; };
const forms = n => [n.toLocaleString('en-US'), String(n), ...abbr(n)];
const has = (t, n, item) => { const names = [item, G.items[item]?.plural].filter(Boolean).map(x => x.toLowerCase()); return forms(n).some(f => names.some(x => t.includes(`${f} ${x}`) || t.includes(`${f}x ${x}`) || t.includes(`~${f} ${x}`))); };
const iconForm = (t, r) => { const m = r.text.match(/^(\w+) ([\d,]+) (.+?)(?: (from .+|to your Bees|to the .+))?$/); if (!m) return false; const n = +m[2].replace(/,/g, ''), item = m[3].trim(), names = [item, G.items[item]?.plural, item + 's'].filter(Boolean).map(x => x.toLowerCase()), tail = m[4] ? ' ' + norm(m[4]) : ''; return forms(n).some(f => names.some(x => t.includes(`${m[1].toLowerCase()} ${item.toLowerCase()} ${f} ${x}${tail}`))); };
const bad = [], n = { recipe: 0, cost: 0, req: 0, reward: 0, bonus: 0, slot: 0 };
for (const [k, r] of Object.entries(G.recipes)) for (const [i, q] of Object.entries(r.in)) { n.recipe++; if (!has(T('Blender'), q, i)) bad.push(`recipe ${k}: ${q} ${i}`); }
for (const [k, e] of Object.entries(G.equipment)) { if (e.gone) continue; for (const [i, q] of Object.entries(e.cost)) { if (i === 'Robux' || !q) continue; n.cost++; const t = T(k); if (!has(t, q, i) && !(i === 'Honey' && forms(q).some(f => t.includes(f)))) bad.push(`cost ${k}: ${q} ${i}`); } }
for (const q of G.quests) {
  const t = T(q.npc); if (!t) { bad.push('no page ' + q.npc); continue; }
  for (const r of q.reqs) { if (r.f) continue; n.req++; if (!t.includes(norm(r.text)) && !iconForm(t, r)) bad.push(`req ${q.id}: ${r.text}`); }
  for (const [i, v] of Object.entries(q.rewards)) { if (v < 0) continue; n.reward++; if (!['Polar Power', 'Science Enhancement'].includes(i) && !has(t, v, i)) bad.push(`reward ${q.id}: ${v} ${i}`); }
}
for (const [k, b] of Object.entries(G.bees)) { n.bonus++; if (!b.bonus || !T(k).includes(norm(b.bonus).replace(/\.$/, ''))) bad.push(`bonus ${k}: ${b.bonus}`); }
for (const s of G.slots) { n.slot++; if (!T('Hive Slot').includes(s.toLocaleString('en-US').toLowerCase())) bad.push('slot ' + s); }
console.log('checked', n, 'disagreements', bad.length); console.log(bad.join('\n')); process.exitCode = bad.length ? 1 : 0;
