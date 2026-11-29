// Reads the Obsidian vault (read-only) and writes data/game.json + data/corpus.json.
// Every record keeps `src` = [page title, revision id] so the app can cite it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const VAULT = process.argv[2] || path.join(here, '..', '..', 'Bee Swarm Simulator Vault');
const OUT = path.join(here, '..', 'data', 'game.json');
const SRC = path.join(VAULT, '90 Source', 'wikitext');
const pages = JSON.parse(fs.readFileSync(path.join(VAULT, '04 Indexes', 'pages.json'), 'utf8'));
const byTitle = Object.fromEntries(pages.map(p => [p.title, p]));
const raw = t => {
  const p = byTitle[t];
  if (!p) return '';
  for (const e of ['wiki', 'txt']) {
    const f = path.join(SRC, `${p.pageid}-main.${e}`);
    if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').replace(/\r/g, '');
  }
  return '';
};
const src = t => [t, byTitle[t]?.revision_id || 0];

// ---------- wikitext to text ----------
const num = s => { const m = String(s ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
function evalExpr(b) {
  const m = b.match(/#expr:\s*([\d+\-*/(). ]+?)\s*(?:round\s*(\d+))?\s*$/);
  if (!m) return '';
  try { const v = Function(`return (${m[1]})`)(); return m[2] ? +v.toFixed(+m[2]) : v; } catch { return ''; }
}
function expandOnce(t) {
  return t.replace(/\{\{((?:(?!\{\{|\}\}).)*)\}\}/gs, (_, body) => {
    const a = body.split('|').map(s => s.trim()), n = a[0].toLowerCase(), pos = a.slice(1).filter(x => !/^\d+\s*=/.test(x));
    switch (n) {
      case 'cost': return `⟦${pos[0] || ''}~${pos[1] || ''}⟧`;
      case 'color': return pos[0] || '';
      case 'hover': case 'texttip': return pos[1] && /^[\d,.]+$/.test(pos[1]) ? pos[1] : (pos[0] || '');
      case 'tabber': return '\n' + body.slice(body.indexOf('|'));
      case 'removedcontent': return '⟦REMOVED~⟧';
      default: return n.startsWith('#expr') ? ' ' + evalExpr(body) + ' ' : '';
    }
  });
}
function expand(t) {
  t = t.replace(/<!--[\s\S]*?-->/g, '').replace(/<nowiki\s*\/?>/g, '')
    .replace(/\{\{\{!\}\}/g, '{|').replace(/\{\{!\}\}\}/g, '|}').replace(/\{\{!\}\}/g, '|').replace(/\{\{=\}\}/g, '=');
  for (let i = 0; i < 8; i++) { const n = expandOnce(t); if (n === t) break; t = n; }
  return t;
}
const costText = t => t.replace(/⟦REMOVED~⟧/g, '').replace(/⟦([^~⟧]*)~([^⟧]*)⟧/g, (_, n, q) => /\d/.test(q) ? `${q.trim()} ${n.trim()}` : n.trim());
const links = t => t.replace(/\[\[(?:File|Image):(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]/gi, '').replace(/\[\[:?[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[:?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+ ([^\]]*)\]/g, '$1');
const tidy = t => costText(links(String(t ?? ''))).replace(/<br\s*\/?>/gi, '; ').replace(/<ref[\s\S]*?<\/ref>/g, '').replace(/<[^>]+>/g, '').replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/__\w+__/g, '').replace(/\u0001/g, '').replace(/\s+/g, ' ').trim();
const costs = t => {
  const o = {};
  for (const [, n, q] of t.matchAll(/⟦([^~⟧]+)~([^⟧]*)⟧/g)) { const v = num(q); if (v && n !== 'REMOVED') o[n.trim()] = (o[n.trim()] || 0) + v; }
  return o;
};
function sections(t) {
  const out = [{ level: 1, title: '', path: [], body: '' }], stack = [];
  for (const line of t.split('\n')) {
    let m = line.match(/^(={2,5})\s*(.*?)\s*\1\s*$/), level, title;
    if (m) { level = m[1].length; title = tidy(m[2]); }
    else if ((m = line.match(/^\|-\|(.*?)=\s*$/))) { level = 2.5; title = tidy(m[1]); }
    if (!m) { out.at(-1).body += line + '\n'; continue; }
    while (stack.length && stack.at(-1).level >= level) stack.pop();
    stack.push({ level, title });
    out.push({ level, title, path: stack.map(s => s.title), body: '' });
  }
  return out;
}
const CELL_ATTR = /^\s*(?:(?:style|class|width|align|rowspan|colspan|scope|data-[\w-]+)\s*=\s*"[^"]*"\s*)+\|(?!\|)/;
function tables(t) { // top-level tables as rows of raw cells; header cells are prefixed with \u0001
  const out = []; let depth = 0, cur = null;
  for (const line of t.split('\n')) {
    const s = line.trim();
    if (s.startsWith('{|')) { depth++; if (depth === 1) { cur = [[]]; continue; } }
    if (depth === 1) {
      if (s.startsWith('|}')) { depth = 0; out.push(cur.filter(r => r.length)); cur = null; continue; }
      if (s.startsWith('|-')) { cur.push([]); continue; }
      if (s.startsWith('|+')) continue;
      if (s[0] === '!' || s[0] === '|') {
        const h = s[0] === '!';
        for (let c of s.slice(1).split(h ? /!!/ : /\|\|/)) cur.at(-1).push((h ? '\u0001' : '') + c.replace(CELL_ATTR, ''));
        continue;
      }
      const r = cur.at(-1); if (r.length) r[r.length - 1] += '\n' + line;
    } else if (depth > 1 && s.startsWith('|}')) depth--;
  }
  return out;
}
function infobox(t, name) {
  const i = t.search(new RegExp('\\{\\{\\s*' + name + '\\s*[|\\n]', 'i'));
  if (i < 0) return null;
  let d = 0, j = i;
  for (; j < t.length; j++) {
    if (t.startsWith('{{', j)) { d++; j++; } else if (t.startsWith('}}', j)) { d--; j++; if (!d) break; }
  }
  const body = t.slice(i + 2, j - 1).replace(/<!--[\s\S]*?-->/g, ''), o = {}, parts = [];
  let depth = 0, cur = '';
  for (let k = 0; k < body.length; k++) {
    const two = body.slice(k, k + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; k++; }
    else if (two === '}}' || two === ']]') { depth--; cur += two; k++; }
    else if (body[k] === '|' && !depth) { parts.push(cur); cur = ''; }
    else cur += body[k];
  }
  parts.push(cur);
  for (const p of parts.slice(1)) { const e = p.indexOf('='); if (e > 0) o[p.slice(0, e).trim().toLowerCase()] = expand(p.slice(e + 1)).trim(); }
  return o;
}
const cats = t => [...t.matchAll(/\[\[Category:([^\]|]+)/g)].map(m => m[1].trim());
function firstPara(t) {
  let dep = 0; const lines = [];
  for (const l of sections(t)[0].body.split('\n')) {
    if (l.startsWith('{|')) dep++;
    if (!dep && l.trim() && !/^[|!*#:]/.test(l) && !l.startsWith('[[Category')) lines.push(l);
    if (l.startsWith('|}')) dep--;
  }
  return tidy(lines.join(' '));
}
const bullets = (body, re = /^\*[^*]/) => body.split('\n').filter(l => re.test(l)).map(l => tidy(l.replace(/^\*+/, ''))).filter(Boolean);

const main = pages.filter(p => p.namespace === 0 && !p.redirect_target && !/^#redirect/i.test(raw(p.title)));
const X = Object.fromEntries(main.map(p => [p.title, expand(raw(p.title))]));
const redirects = {};
for (const p of pages) if (p.namespace === 0 && p.redirect_target) redirects[p.title] = (typeof p.redirect_target === 'string' ? p.redirect_target : p.redirect_target.title || '').split('#')[0];

// ---------- item names ----------
const plural = {}, stickerNames = new Set();
const itemData = raw('Module:Item data').split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
for (const m of itemData.matchAll(/\["([^"]+)"\]\s*=\s*\{([^}]*)\}/g)) {
  const pl = m[2].match(/\["plural"\]\s*=\s*(['"])(.*?)\1/), ty = m[2].match(/\["itemType"\]\s*=\s*['"]([^'"]+)/);
  if (pl) plural[m[1]] = pl[2];
  if (ty && /Sticker|Skin|Cub/.test(ty[1])) stickerNames.add(m[1]);
}
Object.assign(plural, { 'Royal Jelly': 'Royal Jellies', 'Star Jelly': 'Star Jellies', Enzymes: 'Enzymes', Glitter: 'Glitter', Glue: 'Glues', Oil: 'Oils', Strawberry: 'Strawberries', Blueberry: 'Blueberries' });
const lowerName = {};
for (const k of Object.keys(plural)) { lowerName[plural[k].toLowerCase()] ??= k; lowerName[k.toLowerCase()] = k; }
const singular = s => lowerName[s.trim().replace(/\.$/, '').toLowerCase()] || s.trim().replace(/\.$/, '');

// ---------- recipes ----------
const recipes = {};
for (const tb of tables(X.Blender)) for (const r of tb.slice(1)) {
  if (r.length < 2) continue;
  const name = tidy(r[0]), c = costs(r[1]);
  if (name && Object.keys(c).length) recipes[name] = { in: c, src: src('Blender') };
}

// ---------- equipment ----------
const slotOf = c => c.includes('Tools') ? 'tool' : c.includes('Bags') ? 'bag' : c.includes('Hats') ? 'hat' : c.includes('Belts') ? 'belt' : c.includes('Boots') ? 'boots' : c.includes('Guards') ? 'guard' : null;
const equipment = {};
for (const p of main) {
  const t = raw(p.title), c = cats(t), pl = infobox(t, 'Planter'), sp = infobox(t, 'Sprinkler');
  const ib = infobox(t, 'Accessory') || infobox(t, 'Tool') || infobox(t, 'Bag') || sp || pl || (/^(Parachute|Glider)$/.test(p.title) ? {} : null);
  if (!ib || c.includes('Amulet') || ['Hive Slot', 'Planter', 'Sprinkler'].includes(p.title)) continue;
  const bagBox = infobox(t, 'Bag'), toolBox = infobox(t, 'Tool');
  let slot = sp ? 'sprinkler' : pl ? 'planter' : /^(Parachute|Glider)$/.test(p.title) ? 'glider' : slotOf(c) || (bagBox ? 'bag' : toolBox ? 'tool' : null);
  if (!slot) { console.warn('no slot:', p.title); continue; }
  let cost = {};
  for (const tb of tables(X[p.title])) if (/Crafting Ingredients/i.test(tb[0]?.[0] || '')) { cost = costs(tb.slice(1).flat().join(' ')); break; }
  const ct = tidy(ib.cost || ib.price || '');
  if (!Object.keys(cost).length) {
    const h = ct.match(/([\d,]+)\s*Honey/i) || ct.match(/^([\d,]+)$/);
    if (h) cost.Honey = num(h[1]);
    for (const m of ct.matchAll(/([\d,]+)x?\s+([A-Za-z][\w'\- ]+?)(?=,| and |\.|;|$)/g)) { const n = singular(m[2]); if (n !== 'Honey' && plural[n]) cost[n] = num(m[1]); }
  }
  let stats = [];
  const ss = sections(X[p.title]).find(s => /^Stats/i.test(s.title));
  if (ib.stats) stats = ib.stats.split(/<br\s*\/?>/).map(tidy).filter(Boolean);
  else if (ss) stats = bullets(ss.body).map(s => s.replace(/\.$/, ''));
  const all = tidy(X[p.title].slice(0, 7000)), req = [];
  let shop = ib.shop ? tidy(ib.shop) : (all.match(/(?:in|from|at|inside)(?: of)? (?:the )?((?:[A-Z0-9][\w'.]*\s)*(?:Shop|HQ|Lair|Cave|Guild|Tent))\b/) || [])[1] || '';
  shop = shop.replace(/^The /, '').trim();
  const rq = all.match(/completed? (?:at least )?(\d+) (?:quests from )?(Gifted (?:Riley|Bucko) Bee)/);
  if (rq) req.push({ npc: rq[2], n: +rq[1] });
  if (ib.requires) req.push({ text: tidy(ib.requires) });
  const e = equipment[p.title] = { slot, cost, stats, shop, req, desc: tidy(ib.description || '').replace(/^"|"$/g, ''), color: c.find(x => /^(Red|Blue)$/.test(x)) || '', src: src(p.title) };
  if (c.includes('Removed Content') || /\{\{\s*Unobtainable/i.test(t)) e.gone = true;
  if (slot === 'tool') e.tool = { range: tidy(ib.range), time: num(ib.time), collect: num(ib.collectbase) };
  if (slot === 'tool') {
    const x = k => num(ib[k]), mult = ['white', 'red', 'blue'].map(c => [c, x(c + 'multiplier')]).filter(([, v]) => v && v !== 1);
    e.stats = [x('collectbase') && `Collects ${x('collectbase')} pollen`, ib.range && `From ${tidy(ib.range)} patches`, x('time') && `Every ${x('time')}s`, ...mult.map(([c, v]) => `x${v} ${c} pollen`), ib.specialmultiplier && !/\?/.test(ib.specialmultiplier) && tidy(ib.specialmultiplier)].filter(Boolean);
    const q = X[p.title] && raw(p.title).match(/\{\{Quote\|(?:quote=)?([^}]*)\}\}/); if (q && !e.desc) e.desc = tidy(q[1]);
  }
  if (slot === 'sprinkler') e.stats = [['count', 'Sprinklers'], ['radius', 'Radius'], ['power', 'Power'], ['rate', 'Rate']].filter(([k]) => ib[k]).map(([k, t]) => `${t}: ${tidy(ib[k])}`);
  e.img = (ib.image1 || ib.image || '').replace(/^File:/i, '').trim();
  if (slot === 'bag') e.capacity = num(ib.capacity);
  if (slot === 'guard') e.side = (all.match(/(left|right) shoulder/i) || [])[1]?.toLowerCase() || null;
  if (pl) {
    const dt = sections(X[p.title]).find(s => /^Drops/i.test(s.title))?.body || X[p.title];
    const g = dt.match(/guaranteed to (?:be|drop|give) ([\s\S]*?)\.\s/), tb = { guaranteed: g ? costs(g[1]) : {} };
    for (const m of dt.matchAll(/(?:^|\n)\|?(Bonus|Other)\n([\s\S]*?)(?=\n\|?(?:Bonus|Other)\n|$)/g)) tb[m[1].toLowerCase()] = [...m[2].matchAll(/⟦([^~⟧]+)~[^⟧]*⟧\s*(\([^)]*\))?/g)].map(x => [x[1].trim(), tidy(x[2]).replace(/[()]/g, '')]);
    if (!tb.bonus && ib.item) tb.bonus = tidy(ib.item).replace(/Waxes/, 'Soft Wax; Hard Wax').split(/;|\*/).map(s => [s.trim(), '']).filter(x => x[0]);
    if (!tb.other) tb.other = [...new Set([...dt.matchAll(/⟦([^~⟧]+)~/g)].map(m => m[1].trim()))].filter(n => plural[n] && !stickerNames.has(n) && !/Planter/.test(n) && !tb.bonus?.some(b => b[0] === n)).map(n => [n, '']);
    e.planter = { hours: num(tidy(ib.grow)), growBonus: tidy(ib.growbonus), nectar: tidy(ib.nectar), pollen: tidy(ib.pollen), reusable: /yes/i.test(ib.reusable || ''), ...tb };
  }
}

// ---------- shop location: trust the shop pages' own listings over prose ----------
for (const p of main) {
  if (!cats(raw(p.title)).includes('Shops') || /Catalog|^Shops$|Robux|Hub Field|Ticket Tent|Boost Market/.test(p.title)) continue;
  for (const r of tables(X[p.title]).flat()) for (const m of (r[0] || '').matchAll(/\[\[(?!File)([^\]|]+)/g)) if (equipment[m[1]] && !equipment[m[1]].shopOk) Object.assign(equipment[m[1]], { shop: p.title, shopOk: 1 });
}
for (const e of Object.values(equipment)) delete e.shopOk;
equipment['Demon Mask'].shop = 'Lava Obby'; // "purchasable in the Lava Obby" (vault: Demon Bee)
equipment['Diamond Mask'].shop = 'Diamond Room'; // "reached by ... the Cloud Obby" (vault: Diamond Mask)

// ---------- planter special drops ----------
const planterSpecials = [];
for (const tb of tables(X.Planter)) if (/^\u0001\s*Item/.test(tb[0]?.[0] || '')) for (const r of tb.slice(1)) {
  if (r.length < 2) continue;
  for (const text of bullets(r[1], /^\*/)) planterSpecials.push({ item: tidy(r[0]), text });
}

// ---------- fields, mobs, bees ----------
const prefs = {};
for (const m of raw('Module:Field Preferences/data').matchAll(/\["([^"]+)"\]\s*=\s*\{\s*\["liked"\]\s*=\s*\{([^}]*)\},\s*\["disliked"\]\s*=\s*\{([^}]*)\}/g)) prefs[m[1]] = [m[2], m[3]].map(s => [...s.matchAll(/"([^"]+)"/g)].map(x => x[1]));
const fields = {};
for (const p of main) {
  const ib = infobox(raw(p.title), 'Field');
  if (!ib || /Brick/.test(p.title)) continue;
  const ft = infobox(raw(p.title), 'FieldTable') || {};
  const tk = tidy(sections(X[p.title])[0].body).match(/can (?:rarely )?(?:spawn|produce) (.*?) tokens?\b/i);
  fields[p.title] = { color: tidy(ib.fieldcolor), bees: num(ib.bees) || 0, nectar: tidy(ib.nectar), flowers: num(ft.flowers) || 0, white: +ft.white || 0, red: +ft.red || 0, blue: +ft.blue || 0, tokens: tk ? tk[1] : '', liked: prefs[p.title]?.[0] || [], disliked: prefs[p.title]?.[1] || [], src: src(p.title) };
}
const RAR = /(guaranteed|nearly impossible|unfathomably rare|exceptionally rare|extremely rare|very rare|uncommon|very common|common|rare|exceptionally low|extremely low)/i;
const mobs = {};
for (const p of main) {
  const ib = infobox(raw(p.title), 'Mob');
  if (!ib) continue;
  const c = cats(raw(p.title)), drops = [];
  for (const s of sections(X[p.title])) if (/Drops|Rewards/i.test(s.path[0] || '') && !/outdated|former|no longer|beesmas/i.test(s.path.join())) for (const l of s.body.split('\n')) {
    if (!/^\*/.test(l) || /REMOVED|Beesmas only/i.test(l)) continue;
    const m = l.match(/⟦([^~⟧]+)~/);
    if (m && !stickerNames.has(m[1].trim())) drops.push([m[1].trim(), (tidy(l).match(RAR) || [''])[0].toLowerCase()]);
  }
  if (!drops.length) for (const s of sections(X[p.title])) if (/Drops|Rewards/i.test(s.path[0] || '') && !/outdated|former|no longer|beesmas/i.test(s.path.join())) for (const m of s.body.matchAll(/⟦([^~⟧]+)~/g)) { const n = m[1].trim(); if (n !== 'REMOVED' && n !== 'Honey' && !stickerNames.has(n) && !drops.some(d => d[0] === n)) drops.push([n, '']); }
  mobs[p.title] = { level: tidy(ib.level), hp: tidy(ib.hp), timer: tidy(ib.timer), where: tidy(ib.location), drops, gone: c.some(x => /Removed/.test(x)) || undefined, event: c.some(x => /Beesmas|Egg Hunt|Robo|Retro|Gummy Invasion/.test(x)) || undefined, src: src(p.title) };
}
const bees = {};
for (const p of main) {
  const ib = infobox(raw(p.title), 'Bee');
  if (!ib || !ib.rarity) continue;
  const t = X[p.title], secs = sections(t), ab = secs.find(s => /Abilities/i.test(s.title)), st = secs.find(s => /^Stats/i.test(s.title));
  const gb = t.match(/Gifted Hive Bonus[^\]]*\]\]'*:?'*:?\s*([^\n]*)/), tr = t.match(/favou?rite treats? (?:is|are)(?: the| a)? (?:⟦([^~⟧]+)|\[\[([^\]|]+))/);
  const how = sections(t)[0].body.split(/\n+/).map(tidy).join(' ').split(/(?<=\.)\s+/).filter(x => /hatch|obtain|purchas|bought|available in|costs|reward/i.test(x) && !/gifted|favou?rite/i.test(x)).slice(0, 2).join(' ');
  bees[p.title] = { rarity: tidy(ib.rarity), color: tidy(ib.color), energy: num(ib.energy), speed: num(ib.speed), attack: num(ib.attack), skin: ib.skincolor1 || '', desc: tidy(ib.description), bonus: gb ? tidy(gb[1]).replace(/^:\s*/, '') : '', treat: tr ? singular(tr[1] || tr[2]) : '', how, img: (ib['image-orig'] || '').trim(), gimg: (ib['image-gifted'] || '').trim(), abilities: ab ? bullets(ab.body) : [], stats: st ? bullets(st.body).filter(l => !/Gifted Hive/.test(l)) : [], likes: [], dislikes: [], src: src(p.title) };
}
for (const [f, [l, d]] of Object.entries(prefs)) { for (const b of l) bees[b]?.likes.push(f); for (const b of d) bees[b]?.dislikes.push(f); }

// ---------- quests ----------
const NPCS = ['Black Bear', 'Mother Bear', 'Brown Bear', 'Panda Bear', 'Science Bear', 'Polar Bear', 'Dapper Bear', 'Spirit Bear', 'Gummy Bear', 'Gifted Bucko Bee', 'Gifted Riley Bee', 'Honey Bee (NPC)', 'Onett', 'Robo Bear'];
const texmath = s => s.replace(/<math>([\s\S]*?)<\/math>/g, (_, m) => {
  let e = m.replace(/\\left|\\right/g, '').replace(/,/g, '').replace(/\\lfloor/g, 'floor(').replace(/\\rfloor/g, ')').replace(/\\times|\\cdot/g, '*');
  e = e.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))').replace(/\s+/g, '').replace(/n/g, 'X');
  return `‹${e}›`;
});
const fieldNames = Object.keys(fields).sort((a, b) => b.length - a.length);
function parseReq(text) {
  const t = text.replace(/\.$/, ''), r = { text: t }, fm = t.match(/‹([^›]+)›/);
  if (fm) r.f = fm[1]; else { const n = num((t.match(/\d[\d,]*(?:\.\d+)?/) || [''])[0]); if (n != null) r.n = n; }
  const field = fieldNames.find(f => t.toLowerCase().includes(f.toLowerCase())); if (field) r.field = field;
  const col = t.match(/\b(White|Red|Blue)\b(?= (?:Pollen|Flowers|Ability|Boost|Bloom|Tokens))/i); if (col) r.color = col[1][0].toUpperCase() + col[1].slice(1).toLowerCase();
  const Q = '(?:‹[^›]*›|\\b\\d[\\d,]*|\\ban?\\b)\\s*', grab = re => (t.match(new RegExp(re, 'i')) || [])[1];
  if (/\bgoo\b/i.test(t) && /^collect/i.test(t)) r.kind = 'goo';
  else if (/^collect.*pollen with planters/i.test(t)) r.kind = 'planter';
  else if (/pollen/i.test(t) && /^collect/i.test(t) && !/token/i.test(t)) r.kind = 'pollen';
  else if (/^(defeat|kill)/i.test(t)) { r.kind = 'mob'; r.what = (grab('^\\w+\\s+' + Q + '(.+?)(?:\\s+(?:in|from) the .*)?$') || t.replace(/^\w+\s+/, '')).trim(); }
  else if (/^donate/i.test(t)) { r.kind = 'donate'; r.item = singular(grab(Q + '(.+?)\\s+to the') || ''); }
  else if (/^feed/i.test(t)) { r.kind = 'feed'; r.item = singular(grab(Q + '(.+?)\\s+to your') || ''); }
  else if (/^use (?:the )?[A-Z].* \d+ times?$/i.test(t) && !/^use \d/i.test(t)) { r.kind = 'machine'; r.what = grab('^use (?:the )?(.+?) \\d+ times?$'); }
  else if (/^use/i.test(t)) { r.kind = 'use'; r.item = singular(grab('^use\\s+' + Q + '(.+)$') || ''); }
  else if (/petals?\b/i.test(t) && /^(catch|collect)/i.test(t)) r.kind = 'petal';
  else if (/nectar/i.test(t) && /^collect/i.test(t)) r.kind = 'nectar';
  else if (/^collect.*tokens?/i.test(t)) { r.kind = 'token'; r.what = grab(Q + '(.+?)\\s+Tokens?'); const it = singular(r.what || ''); if (plural[it]) r.item = it; const fr = grab('tokens? from (?:the )?(.+)$'); if (fr) r.from = fr; }
  else if (/^collect \d[\d,]* /i.test(t) && plural[singular(grab('^collect \\d[\\d,]* (.+?)(?: from .*)?$') || '')]) { r.kind = 'token'; r.item = singular(grab('^collect \\d[\\d,]* (.+?)(?: from .*)?$')); const fr = grab(' from (?:the )?(.+)$'); if (fr) r.from = fr; }
  else if (/^(pop|deal|reach).*puffshroom/i.test(t)) r.kind = 'puff';
  else r.kind = /^(discover|obtain|have)/i.test(t) ? 'milestone' : /^craft/i.test(t) ? 'craft' : /^complete/i.test(t) ? 'complete' : /^earn/i.test(t) ? 'badge' : /^raise/i.test(t) ? 'raise' : /^match/i.test(t) ? 'memory' : 'other';
  return r;
}
function parseReward(s) {
  const parts = s.split(/----/), gain = p => Object.values(costs(p)).some(v => v > 0);
  const body = (parts.filter(gain).at(-1) || parts.at(-1)).split(/<br\s*\/?>|\n/).filter(l => !/when quest accepted|upon receiving|‹/i.test(l)).join('<br>\n'), o = costs(body);
  for (const m of links(body).replace(/'{2,}/g, '').matchAll(/([\d,]+)x?\s+(?:⟦([^~⟧]+)~[^⟧]*⟧|(Honey))/g)) o[(m[2] || m[3]).trim()] ??= num(m[1]);
  for (const n of ['Polar Power', 'Science Enhancement']) if (body.includes(n)) o[n] = 1;
  return o;
}
const quests = [];
for (const npc of NPCS) {
  let order = 0;
  for (const s of sections(texmath(X[npc].replace(/<\/?tabber>/g, '')))) {
    if (/outdated|removed|former|beesmas|egg hunt|limited|expired|event|dialogue|trivia|\bold\b|ornament|other quests|gummy invasion/i.test(s.path.join(' '))) continue;
    for (const tb of tables(s.body)) {
      if (!/^\u0001/.test(tb[0]?.[0] || '')) continue;
      const head = tb[0].map(tidy), qi = head.findIndex(h => /^Quest/i.test(h)), ri = head.findIndex(h => /Requirements/i.test(h)), wi = head.findIndex(h => /^Reward/i.test(h)), bi = head.findIndex(h => /bees/i.test(h));
      if (ri < 0 || (qi < 0 && !/^(Robo|Honey)/.test(npc))) continue;
      for (const r of tb.slice(1)) {
        if (r.length <= ri) continue;
        let name = qi >= 0 ? tidy(r[qi]) : npc === 'Robo Bear' ? 'Repairing Robo Bear' : 'Honey Bee: Honey Hunt';
        const nm = name.match(/^(.*?)\s*\((\d+)\)$/); if (nm) name = nm[1];
        const reqs = bullets(r[ri], /^\s*\*/).map(x => parseReq(x.replace(/^\*+\s*/, ''))).filter(q => q.text);
        if (!name || !reqs.length || name.startsWith('⌛') || /before the changes|not available/i.test(name)) continue;
        name = name.replace(/\s*\(You need.*$/, '');
        order++;
        quests.push({ id: `${npc}/${name}`, npc, name, order: nm ? +nm[2] : order, group: s.title, reqs, rewards: wi >= 0 && r[wi] ? parseReward(r[wi]) : {}, repeat: /^(Brown|Polar|Gifted|Honey)/.test(npc) || (/repeatable/i.test(s.path.join(' ')) && !/non-repeatable/i.test(s.path.join(' '))), minBees: bi >= 0 ? num(r[bi]) || 0 : 0, src: src(npc) });
      }
    }
  }
}
const seen = new Set();
for (const q of quests) { if (seen.has(q.id)) q.id += '#' + q.order; seen.add(q.id); }

// ---------- items + ways to obtain ----------
const need = new Set();
for (const [k, r] of Object.entries(recipes)) { need.add(k); Object.keys(r.in).forEach(i => need.add(i)); }
for (const e of Object.values(equipment)) Object.keys(e.cost).forEach(i => need.add(i));
for (const p of main) {
  const c = cats(raw(p.title));
  if (c.includes('Inventory') && !c.includes('Beequips') && !stickerNames.has(p.title) && !/^(Debug Wax|Nectar Tester|Broken Drive|Eviction|Plastic Egg|Sprinklers|Sticker|Translator|7-Pronged Cog|Festive Planter|Ticket Planter|BBM's Apology|Brick|Present.*|Planter|Planters|Waxes|Balloon|Beequip|Treats|Jelly|Drives|Nectar Vial|Egg|Presents?|Cogs?)$/.test(p.title)) need.add(p.title);
}
for (const q of quests) for (const r of q.reqs) if (r.item && plural[r.item] && ['donate', 'feed', 'use'].includes(r.kind)) need.add(r.item);
const TAGS = [['craft', /blender/i], ['planter', /planter/i], ['memory', /memory match/i], ['shrine', /wind shrine|badge shiver/i], ['sprout', /sprout/i], ['sticker', /sticker/i], ['robux', /robux/i], ['event', /beesmas|bee bear|egg hunt|festive|present|gift box|snowbear|snowflake/i], ['cub', /cub buddy/i], ['robo', /robo bear challenge|robo party/i], ['ant', /ant challenge/i], ['shop', /purchas|\bbuy|shop|bought/i], ['dispenser', /dispenser|honeystorm|summoner/i], ['quest', /quest|complet/i], ['leaf', /lea(f|ves)\b|sparkle|bloom|meteor|firefl/i], ['boss', /king beetle|tunnel bear|coconut crab|stump snail|mondo chick|commando|stick bug|vicious|windy bee|puffshroom/i], ['mob', /drop from|defeat|beetle|ladybug|mantis|spider\b|scorpion|werewolf|aphid|\bants?\b/i], ['field', /field|patch|forest|flowers/i], ['code', /\bcodes?\b/i]];
function obtain(title, only) {
  const out = [];
  for (const s of sections(X[title] || '')) {
    const pth = s.path.join(' > ');
    const starJelly = only && pth === 'Star Jelly';
    if ((!starJelly && !/ways to obtain|how to (get|obtain)|obtaining|ways of obtaining/i.test(pth)) || /token locations/i.test(pth) || /outdated|no longer|former|removed|\bold\b|expired/i.test(pth)) continue;
    if (only ? !only.test(pth) : title === 'Royal Jelly' && /Star Jelly/.test(pth)) continue;
    const parents = [];
    for (const l of s.body.replace(/\{\|[\s\S]*?\n\|\}/g, '').split('\n')) {
      const m = l.match(/^(\*+)\s*(.*)$/);
      if (!m || /REMOVED/.test(m[2])) continue;
      const d = m[1].length, text = tidy(m[2]).replace(/[:.]$/, '');
      parents.length = d - 1; const parent = parents[d - 2] || ''; parents[d - 1] = text;
      if (!text || /blender/i.test(text + parent) || /^#/.test(text) || /no longer|was removed|during (?:the )?(?:20\d\d|beesmas 20)|expired|\bgave\b|w(?:ere|as) (?:only )?obtainable|discontinued/i.test(text + parent)) continue;
      const full = parent ? `${parent} → ${text}` : text;
      let tag = (TAGS.find(([, re]) => re.test(text)) || TAGS.find(([, re]) => re.test(full)) || [''])[0];
      const sub = s.path.at(-1);
      if (!tag) tag = /quest/i.test(sub) ? 'quest' : /drop/i.test(sub) ? 'mob' : 'other';
      const q = num((text.match(/(?:worth|gives?|rewards?|drops?|grants?) (\d[\d,]*)/) || [])[1]);
      out.push({ text: full, tag, rare: (text.match(RAR) || (/while|others/i.test(parent) || /chance|may |can /i.test(text) || text.length > 45 ? null : parent.match(RAR)) || [''])[0].toLowerCase(), ...(q ? { q } : {}), own: text });
    }
  }
  const par = new Set(out.map(o => o.text.includes(' → ') ? o.text.split(' → ')[0] : null));
  return out.filter(o => !par.has(o.text) || o.tag === 'craft').map(({ own, ...o }) => o);
}
const items = {};
for (const n of [...need].sort()) {
  if (['Honey', 'Planter', 'Robux', '7-Pronged Cog', 'Sticker', 'Sprinklers', 'Broken Drive'].includes(n)) continue;
  let title = X[n] ? n : redirects[n] && X[redirects[n]] ? redirects[n] : X[plural[n]] ? plural[n] : null, only = null;
  if (n === 'Star Jelly') { title = 'Royal Jelly'; only = /^Star Jelly/; }
  const t = title ? raw(title) : '', ib = infobox(t, 'Consumables') || infobox(t, 'Inventory') || {};
  items[n] = { img: (ib.image || ib.image1 || '').replace(/^File:/i, '').trim(), plural: plural[n] || n + 's', desc: tidy(ib.description), obtain: title ? obtain(title, only) : [], src: title ? src(title) : null };
  if (cats(t).some(c => /Beesmas|Egg Hunt/.test(c))) items[n].event = true;
}

// ---------- tables of facts ----------
const slots = [];
for (const tb of tables(X['Hive Slot'])) for (const r of tb.slice(1)) if (r.length >= 4) slots.push(num(r[2]));
const gates = [];
for (const p of main) {
  const ib = infobox(raw(p.title), 'Bee Gate') || infobox(raw(p.title), 'Bee_Gate');
  if (!ib) continue;
  const list = s => (s || '').split('\n').map(l => tidy(l.replace(/^\*/, '')).replace(/\.$/, '')).filter(Boolean);
  gates.push({ name: p.title, bees: num((p.title.match(/\d+/) || [])[0]) ?? num((tidy(X[p.title]).match(/(?:requires?|need|have)(?: at least)? (\d+)/i) || tidy(X[p.title]).match(/(\d+) bees/i) || [])[1]), fields: list(ib.fields), shops: list(ib.shops), bears: list(ib.bears), extras: list(ib.extras), src: src(p.title) });
}
const bond = [];
for (const tb of tables(X.Bond)) if (/level/i.test(tidy(tb[0]?.[0] || ''))) for (const r of tb.slice(1)) { const v = r.map(c => num(tidy(c))); if (v[0] != null) bond.push(v); }
const favor = {};
for (const r of (tables(X['Wind Shrine'])[0] || []).slice(1)) { const n = (r[0]?.match(/⟦([^~⟧]+)/) || [])[1]; if (n) favor[n.trim()] = tidy(r[1]); }

const starTiers = (tables(X['Star Amulet'])[0] || []).slice(1).map(r => ({ types: num(tidy(r[0])), honey: num((tidy(r[0]).match(/costs ([\d,]+)/) || [])[1]), name: tidy(r[1]) })).filter(x => x.types);
const gp = tidy(sections(X['Gifted Bee'])[0].body), odd = (n, re) => num((gp.match(re) || [])[1]);
const giftOdds = { Rare: odd(0, /1 in ([\d,]+)\) chance for Rare/), Epic: odd(0, /1 in ([\d,]+)\) chance for Epic/), Common: odd(0, /1 in ([\d,]+)\) chance for Common/), Legendary: odd(0, /1 in ([\d,]+)\) chance for Common and Legendary/), Mythic: odd(0, /1 in ([\d,]+)\) chance for Mythic/), jelly: odd(0, /0\.4% \(1 in ([\d,]+)\)/), ginger: odd(0, /1% \(1\/([\d,]+)\)/) };
const jellyOdds = {}; for (const r of (tables(X['Royal Jelly'])[0] || []).slice(1)) if (r.length > 1) jellyOdds[tidy(r[0])] = num(tidy(r[1]));

const mutations = [...raw('Module:Mutation Stats/data').matchAll(/(\w+) = \{\s*DisplayOrder = (\d+);([\s\S]*?)\n    \};/g)].map(m => { const g = k => (m[3].match(new RegExp(k + ' = "([^"]+)"')) || [])[1], ar = k => (m[3].match(new RegExp(k + ' = \\{([^}]+)\\}')) || [])[1].split(',').map(Number); return { id: m[1], name: g('DisplayName'), op: g('Op'), color: g('Color'), tint: g('ColorDesc'), step: +(m[3].match(/\n\s*Interval = ([\d.]+)/) || [])[1], min: ar('MinValue')[0], max: ar('MaxValue') }; });

// ---------- search corpus ----------
const skip = new Set(['Leaderboards', 'Removed Content', 'Bee Swarm Simulator Wiki']), docs = [];
for (const p of main) {
  if (cats(raw(p.title)).some(x => skip.has(x)) || /Probability|Leaderboard|^(All-Time|Daily Top|Global|Top |Fastest|Highest)|^Updates$|^Codes?$|20(18|19|20|21|22|23|24|25)/.test(p.title)) continue;
  const parts = [];
  for (const s of sections(X[p.title])) {
    if (/gallery|trivia|dialogue|outdated|no longer|history|references/i.test(s.path.join())) continue;
    const body = s.body.split('\n').filter(l => !/^\s*(\{\||\|\}|\|-)/.test(l) && !/^\[\[(Category|File|[a-z-]{2,5}:)/.test(l)).map(l => tidy(l.replace(/^[|!]/, ''))).filter(x => x.length > 2).join(' · ');
    if (body) parts.push([s.title, body.slice(0, 1600)]);
  }
  if (parts.length) docs.push({ t: p.title, r: p.revision_id, s: parts.slice(0, 14) });
}

const collected = JSON.parse(fs.readFileSync(path.join(VAULT, '04 Indexes', 'catalog.json'), 'utf8')).collected_at;
const game = { meta: { collected, gameUpdate: (raw('Updates').match(/\{\{Tabber\s*\n\|([\d.\-]+)/) || [])[1], license: 'CC BY-SA 3.0' }, items, recipes, equipment, planterSpecials, fields, mobs, bees, quests, slots, favor, gates, bond, starTiers, giftOdds, jellyOdds, mutations };
fs.writeFileSync(OUT, JSON.stringify(game));
fs.writeFileSync(OUT.replace('game.json', 'corpus.json'), JSON.stringify(docs));
console.log(Object.fromEntries(Object.entries(game).map(([k, v]) => [k, Array.isArray(v) ? v.length : Object.keys(v).length])), 'docs', docs.length, fs.statSync(OUT).size, fs.statSync(OUT.replace('game.json', 'corpus.json')).size);
