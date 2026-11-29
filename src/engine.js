// Beeline progression engine. Pure functions over game data (G) and a player profile (P).
// Facts come from G and carry a `src`. Anything scored or inferred is labelled as an estimate.
(function (root) {
  'use strict';
  let G = null;
  const E = {};
  const keys = Object.keys, ent = Object.entries;
  const sum = a => a.reduce((x, y) => x + y, 0);
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  E.known = v => typeof v === 'number' && !isNaN(v);

  E.init = game => {
    G = game;
    E.alias = {};
    for (const [n, it] of ent(G.items)) { E.alias[n.toLowerCase()] = n; E.alias[it.plural.toLowerCase()] = n; }
    Object.assign(E.alias, { gumdrop: 'Gumdrops', enzyme: 'Enzymes', treats: 'Treat', 'jelly bean': 'Jelly Beans' });
    for (const n of keys(G.equipment)) E.alias[n.toLowerCase()] ??= n;
    E.questById = Object.fromEntries(G.quests.map(q => [q.id, q]));
    E.fieldNames = keys(G.fields).sort((a, b) => b.length - a.length);
    E.planterNames = keys(G.equipment).filter(n => G.equipment[n].slot === 'planter').sort((a, b) => b.length - a.length);
    E.gateOf = {};
    for (const g of G.gates) for (const n of [...g.shops, ...g.bears, ...g.extras, ...g.fields]) E.gateOf[n] = Math.max(E.gateOf[n] || 0, g.bees || 0);
    return E;
  };
  E.canon = n => E.alias[String(n || '').toLowerCase().trim()] || null;

  // ---------- formatting ----------
  E.fmt = n => {
    if (!E.known(n)) return '?';
    const a = Math.abs(n), trim = x => String(+x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2));
    return a >= 1e15 ? trim(n / 1e15) + 'Qd' : a >= 1e12 ? trim(n / 1e12) + 'T' : a >= 1e9 ? trim(n / 1e9) + 'B' : a >= 1e6 ? trim(n / 1e6) + 'M' : a >= 1e5 ? trim(n / 1e3) + 'K' : Math.round(n).toLocaleString('en-US');
  };
  E.parseNum = s => {
    const m = String(s ?? '').replace(/[,\s]/g, '').match(/^(-?\d+(?:\.\d+)?)(k|m|b|t|qd)?$/i);
    if (!m) return undefined;
    return Math.round(+m[1] * ({ k: 1e3, m: 1e6, b: 1e9, t: 1e12, qd: 1e15 }[(m[2] || '').toLowerCase()] || 1));
  };
  E.clip = (s, n) => { if (s.length <= n) return s; const c = s.slice(0, n), i = Math.max(c.lastIndexOf('. '), c.lastIndexOf('; ')); return (i > n * 0.4 ? c.slice(0, i) : c.slice(0, c.lastIndexOf(' '))) + '.'; };
  E.plural = (n, q) => q === 1 ? n : (G.items[n]?.plural || n);

  // ---------- quest formulas like 250+10*floor(((X-1)/(4))) ----------
  E.evalF = (src, X) => {
    let i = 0;
    const s = src.replace(/\s/g, '');
    function expr() { let v = term(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], t = term(); v = o === '+' ? v + t : v - t; } return v; }
    function term() { let v = fac(); while (s[i] === '*' || s[i] === '/') { const o = s[i++], t = fac(); v = o === '*' ? v * t : v / t; } return v; }
    function fac() {
      if (s.startsWith('floor(', i)) { i += 6; const v = expr(); if (s[i++] !== ')') throw 0; return Math.floor(v); }
      if (s[i] === '(') { i++; const v = expr(); if (s[i++] !== ')') throw 0; return v; }
      if (s[i] === 'X') { i++; return X; }
      const m = s.slice(i).match(/^\d+(\.\d+)?/);
      if (!m) throw 0;
      i += m[0].length; return +m[0];
    }
    try { const v = expr(); return i === s.length ? v : null; } catch { return null; }
  };
  // Which completed-quest counts would produce this objective target?
  E.inferDone = (f, target, max = 2000) => {
    const hit = [];
    for (let X = 1; X <= max; X++) if (E.evalF(f, X) === target) hit.push(X - 1);
    return hit.length ? [hit[0], hit[hit.length - 1]] : null;
  };

  // ---------- profile basics ----------
  E.blank = () => ({ v: 1, name: '', inv: {}, owned: {}, equipped: {}, planters: {}, hive: { slots: 25, cells: [] }, quests: [], done: {}, goals: [], style: { mode: 'mixed', color: '', robux: false }, flags: {}, amulets: [], buffs: {}, reserve: {}, log: [] });
  E.placed = P => (P.hive.cells || []).filter(Boolean).length;
  E.beeCount = P => Math.max(E.placed(P), P.beeCount || 0);
  E.beeKnown = P => E.beeCount(P) > 0;
  E.have = (P, item) => P.inv[item];
  E.canReach = (P, bees) => !bees || !E.beeKnown(P) ? true : E.beeCount(P) >= bees;
  E.doneCount = (P, npc) => {
    if (E.known(P.done[npc])) return P.done[npc];
    const a = P.quests.map(q => E.questById[q.id]).filter(q => q && q.npc === npc && !q.repeat);
    return a.length ? Math.min(...a.map(q => q.order)) - 1 : undefined; // earliest open quest of the line
  };
  E.target = (P, aq, i) => {
    const q = E.questById[aq.id], r = q.reqs[i];
    if (E.known(aq.need?.[i])) return aq.need[i];
    if (r.f) { const d = P.done[q.npc]; return E.known(d) ? E.evalF(r.f, d + 1) ?? undefined : undefined; }
    return r.n ?? 1;
  };
  E.objectives = P => {
    const out = [];
    for (const aq of P.quests) {
      const q = E.questById[aq.id];
      if (!q) continue;
      q.reqs.forEach((r, i) => {
        const need = E.target(P, aq, i), got = aq.prog?.[i], done = got === true || (E.known(got) && E.known(need) && got >= need);
        out.push({ q, aq, i, r, need, got: got === true ? need : got, done, left: done ? 0 : E.known(need) ? need - (E.known(got) ? got : 0) : undefined, pct: done ? 1 : E.known(need) && E.known(got) ? Math.min(1, got / need) : null });
      });
    }
    return out;
  };
  E.questState = (P, aq) => {
    const obs = E.objectives({ ...P, quests: [aq] });
    return { obs, done: obs.filter(o => o.done).length, total: obs.length, ready: obs.length > 0 && obs.every(o => o.done), pct: obs.length ? sum(obs.map(o => o.done ? 1 : o.pct || 0)) / obs.length : 0 };
  };
  E.reqText = (r, need) => r.text.replace(/‹[^›]*›/, E.known(need) ? Math.round(need).toLocaleString('en-US') : '…');

  // ---------- quest chains ----------
  E.chain = (npc, from, to) => G.quests.filter(q => q.npc === npc && !q.repeat && q.order >= from && q.order <= to).sort((a, b) => a.order - b.order);
  E.chainTotals = qs => {
    const t = { color: {}, field: {}, goo: 0, spend: {}, tokens: {}, mobs: {}, other: [], rewards: {} };
    for (const q of qs) {
      for (const r of q.reqs) {
        const n = r.n ?? 1;
        if (r.kind === 'pollen' && r.field) add(t.field, r.field, n);
        else if (r.kind === 'pollen' && r.color) add(t.color, r.color, n);
        else if (r.kind === 'goo') t.goo += n;
        else if (['donate', 'use', 'feed'].includes(r.kind) && r.item && G.items[r.item]) add(t.spend, r.item, n);
        else if (r.kind === 'token') add(t.tokens, r.what || r.item, n);
        else if (r.kind === 'mob') add(t.mobs, r.what, n);
        else t.other.push(r.text);
      }
      for (const [k, v] of ent(q.rewards)) if (v > 0) add(t.rewards, k, v);
    }
    return t;
  };
  // Items that only a quest line hands out (nothing in the vault lists another source).
  E.questOnly = item => {
    const it = G.items[item];
    if (item === 'Honey' || G.recipes[item] || (it && it.obtain.length)) return null;
    const qs = G.quests.filter(q => q.rewards[item] > 0 && !q.repeat);
    return qs.length ? qs.sort((a, b) => a.order - b.order) : null;
  };
  E.nextQuestFor = (P, item, used = {}) => {
    const qs = E.questOnly(item);
    if (!qs) return null;
    const done = E.doneCount(P, qs[0].npc);
    const next = E.known(done) ? qs.find(q => q.order > done && !used.rewards?.has(q.id)) : null;
    return { npc: qs[0].npc, done, next, all: qs };
  };

  // ---------- goals ----------
  E.goalId = g => `${g.type}:${g.id}${g.gifted ? '*' : ''}`;
  E.goalSpec = (P, g, used = {}) => {
    const s = { goal: g, id: E.goalId(g), title: g.id, cost: {}, gates: [], notes: [], src: null, kind: g.type };
    if (g.type === 'equip') {
      const e = G.equipment[g.id];
      if (!e) return s;
      s.cost = { ...e.cost }; s.src = e.src; s.where = e.shop; s.stats = e.stats; s.slot = e.slot;
      const bees = E.gateOf[e.shop];
      if (bees) s.gates.push({ kind: 'bees', n: bees, have: E.beeCount(P), ok: E.beeKnown(P) ? E.beeCount(P) >= bees : null, text: `${e.shop} needs ${bees} bees` });
      for (const r of e.req) {
        if (r.npc) { const d = E.doneCount(P, r.npc); s.gates.push({ kind: 'npc', npc: r.npc, n: r.n, have: d, ok: E.known(d) ? d >= r.n : null, text: `${r.n} ${r.npc} quests` }); }
        else s.gates.push({ kind: 'text', text: r.text, ok: P.flags['gate:' + g.id] ? true : null, flag: 'gate:' + g.id });
      }
      s.owned = !!P.owned[g.id] || (e.slot === 'planter' && P.planters[g.id] > 0);
    } else if (g.type === 'slot') {
      const cur = Math.max(25, P.hive.slots || 25), to = Math.min(50, g.n || cur + 1);
      s.title = `Hive slot ${to}`; s.src = ['Hive Slot', 0];
      s.cost.Honey = sum(G.slots.slice(cur - 25, to - 25)); s.owned = cur >= to; s.where = 'Mountain Top Shop';
      s.gates.push({ kind: 'bees', n: 25, have: E.beeCount(P), ok: E.beeKnown(P) ? E.beeCount(P) >= 25 : null, text: 'Mountain Top Shop needs 25 bees' });
    } else if (g.type === 'item') {
      s.cost[g.id] = g.n || 1; s.title = `${(g.n || 1).toLocaleString('en-US')} ${E.plural(g.id, g.n || 1)}`; s.src = G.items[g.id]?.src;
    } else if (g.type === 'bee') {
      const b = G.bees[g.id];
      s.src = b?.src; s.bee = g.id; s.gifted = !!g.gifted; s.title = (g.gifted ? 'Gifted ' : '') + g.id;
      s.owned = (P.hive.cells || []).some(c => c && c.b === g.id && (!g.gifted || c.g));
      if (g.gifted && !s.owned) {
        const placed = (P.hive.cells || []).some(c => c && c.b === g.id);
        s.gates.push({ kind: 'have', ok: placed ? true : E.placed(P) < E.beeCount(P) || !E.placed(P) ? null : false, text: `Have a ${g.id} in your hive` });
        s.how = E.giftWays(g.id);
      } else if (!s.owned) s.how = E.beeWays(g.id);
      if (g.id === 'Windy Bee' && !s.owned && !g.gifted) {
        s.gates.push({ kind: 'bees', n: 35, have: E.beeCount(P), ok: E.beeKnown(P) ? E.beeCount(P) >= 35 : null, text: 'Wind Shrine is behind the 35 bee gate' });
        s.gates.push({ kind: 'flag', flag: 'petalDonated', ok: P.flags.petalDonated ? true : null, text: 'Donate 1 Spirit Petal to the Wind Shrine' });
        s.notes.push('After the petal, every Cloud Vial donated is a chance at the Windy Bee Egg. The chance rises with favor, but the vault gives no percentage, so Beeline will not estimate how many vials you need.');
        s.luck = 'Cloud Vial';
      }
    } else if (g.type === 'quest') {
      const q = E.questById[g.id];
      s.title = q ? q.name : g.id; s.src = q?.src; s.quest = q;
      if (q && !P.quests.some(a => a.id === q.id)) { const d = E.doneCount(P, q.npc); if (!q.repeat && E.known(d)) { s.owned = d >= q.order; if (!s.owned) s.gates.push({ kind: 'npc', npc: q.npc, n: q.order - 1, have: d, ok: d >= q.order - 1, text: `${q.npc} quest ${q.order - 1} finished` }); } }
      if (q) q.reqs.forEach((r, i) => { const aq = P.quests.find(a => a.id === q.id); if (['donate', 'use', 'feed'].includes(r.kind) && G.items[r.item]) { const left = aq ? E.objectives({ ...P, quests: [aq] })[i].left : r.n; if (left) add(s.cost, r.item, left); } });
    }
    // Quest-only materials pull in their whole questline, including what that questline makes you hand over.
    s.chains = [];
    for (const item of keys(s.cost)) {
      if ((P.inv[item] || 0) - (used['take:' + item] || 0) >= s.cost[item]) continue;
      const nq = E.nextQuestFor(P, item, used);
      if (!nq) continue;
      if (nq.next) (used.rewards ||= new Set()).add(nq.next.id);
      const active = P.quests.find(a => E.questById[a.id]?.npc === nq.npc && !E.questById[a.id].repeat);
      const from = E.known(nq.done) ? nq.done + 1 : nq.all[0].order;
      const qs = nq.next ? E.chain(nq.npc, from, nq.next.order) : [];
      const totals = E.chainTotals(qs), spend = {};
      for (const q of qs) { if (used.charged?.has(q.id)) continue; (used.charged ||= new Set()).add(q.id); q.reqs.forEach((r, i) => {
        if (!['donate', 'use', 'feed'].includes(r.kind) || !G.items[r.item]) return;
        const left = active && active.id === q.id ? E.objectives({ ...P, quests: [active] })[i].left : r.n;
        if (left) add(spend, r.item, left);
      }); }
      s.chains.push({ item, npc: nq.npc, done: nq.done, quests: qs, totals, spend, reward: nq.next });
      s.gates.push({ kind: 'chain', npc: nq.npc, item, n: nq.next?.order, have: nq.done, ok: E.known(P.inv[item]) ? false : null, text: nq.next ? `${item} comes from ${nq.npc} quest ${nq.next.order}` : E.known(nq.done) ? `${item}: no further quest rewards it` : `${item} comes from ${nq.npc} quests ${nq.all.map(q => q.order).join(', ')}` });
    }
    return s;
  };

  // Share of a questline's work that is done, weighted by pollen and goo, counted from the previous reward.
  E.chainPct = (P, c) => {
    if (!E.known(c.done) || !c.reward) return null;
    const all = E.nextQuestFor(P, c.item)?.all || [], prev = [...all].reverse().find(q => q.order <= c.done)?.order || 0, qs = E.chain(c.npc, prev + 1, c.reward.order);
    const w = r => ['pollen', 'goo'].includes(r.kind) ? (r.n || 1) : 0; let tot = 0, got = 0;
    for (const q of qs) { const aq = P.quests.find(a => a.id === q.id), ob = aq ? E.objectives({ ...P, quests: [aq] }) : null; q.reqs.forEach((r, i) => { tot += w(r); if (q.order <= c.done) got += w(r); else if (ob) got += w(r) * (ob[i].done ? 1 : ob[i].pct || 0); }); }
    return tot ? got / tot : 0;
  };
  E.beeWays = b => {
    const x = G.bees[b], o = [];
    if (x.how) o.push({ t: x.how, src: x.src });
    const j = G.jellyOdds[x.rarity], same = keys(G.bees).filter(k => G.bees[k].rarity === x.rarity).length;
    if (x.rarity !== 'Event' && j) o.push({ t: `Royal Jelly turns a bee into a ${x.rarity} bee ${j}% of the time. There are ${same} ${x.rarity} bees, and the vault does not list their individual odds here.`, src: ['Royal Jelly', 0] });
    if (!o.length) o.push({ t: 'The vault page does not spell out a source in its introduction. Open the wiki page.', src: x.src });
    return o;
  };
  E.giftWays = b => {
    const x = G.bees[b], o = [{ t: 'A Star Treat always works. The Ticket Tent sells it for 1,000 Tickets.', src: ['Star Treat', 0] }];
    if (x.rarity !== 'Event') {
      const n = G.giftOdds[x.rarity];
      if (x.treat && n) o.push({ t: `Each ${x.treat} (favorite treat) has a 1 in ${n.toLocaleString('en-US')} chance, and double bond.`, src: ['Gifted Bee', 0] });
      o.push({ t: `Royal Jelly and eggs are gifted 1 in ${G.giftOdds.jelly}, but the bee type is random.`, src: ['Gifted Bee', 0] });
      o.push({ t: 'A Star Jelly always gives a gifted bee, but the type is random.', src: ['Royal Jelly', 0] });
    }
    o.push({ t: `A Gingerbread Bear has a 1 in ${G.giftOdds.ginger} chance.`, src: ['Gifted Bee', 0] });
    return o;
  };
  // ---------- resource allocation across goals ----------
  // Goals are served in priority order. Quest hand-ins in progress are tracked as competing claims.
  E.allocate = P => {
    const free = { ...P.inv }, claims = {}, specs = [], used = {};
    for (const [k, v] of ent(P.reserve || {})) if (E.known(free[k])) free[k] = Math.max(0, free[k] - v);
    for (const g of P.goals) {
      const s = E.goalSpec(P, g, used);
      if (!s.owned) {
        s.lines = ent(s.cost).map(([item, need]) => {
          const own = P.inv[item], avail = free[item], unknown = !E.known(own);
          const take = unknown ? 0 : Math.min(Math.max(0, avail), need);
          if (!unknown) free[item] = avail - take;
          add(used, 'take:' + item, take);
          add(claims[item] ||= {}, s.title, need);
          return { item, need, own, take, short: need - take, unknown, alone: unknown ? need : Math.max(0, need - own) };
        });
        for (const c of s.chains) for (const [item, n] of ent(c.spend)) { add(claims[item] ||= {}, `${c.npc} quests for ${s.title}`, n); if (E.known(free[item])) free[item] = Math.max(0, free[item] - n); }
        const itemLines = s.lines.filter(l => l.item !== 'Honey');
        s.itemsReady = itemLines.filter(l => l.short === 0).length; s.itemsTotal = itemLines.length;
        s.complete = s.lines.every(l => l.short === 0) && s.gates.every(x => x.ok !== false);
        s.maybe = s.complete && s.gates.some(x => x.ok === null);
        // Progress is the weakest requirement, because that is what you are actually waiting on.
        const parts = [];
        for (const l of s.lines) if (!E.questOnly(l.item)) parts.push({ t: E.plural(l.item, l.need), v: l.unknown ? null : l.need ? Math.min(1, l.take / l.need) : 1 });
        for (const x of s.gates) {
          if (x.kind === 'npc' || x.kind === 'bees') parts.push({ t: x.text, v: E.known(x.have) && x.n && (x.kind === 'npc' || x.have) ? Math.min(1, x.have / x.n) : x.ok ? 1 : null });
          else if (x.kind === 'chain') { const c = s.chains.find(k => k.item === x.item); parts.push({ t: `${c.npc} questline`, v: E.chainPct(P, c) }); }
          else parts.push({ t: x.text, v: x.ok === true ? 1 : x.ok === false ? 0 : null });
        }
        if (s.quest) { const aq = P.quests.find(a => a.id === s.quest.id); parts.length = 0; parts.push({ t: s.quest.name, v: aq ? E.questState(P, aq).pct : 0 }); }
        s.parts = parts; s.unknowns = parts.filter(p => p.v === null).length;
        const kn = parts.filter(p => p.v !== null).sort((a, b) => a.v - b.v);
        s.weak = kn[0] || null; s.progress = kn.length ? kn[0].v : null;
        s.mats = s.lines.length ? sum(s.lines.filter(l => !l.unknown).map(l => Math.min(1, l.take / l.need))) / s.lines.length : null;
        // Long haul (a judgement, not a fact): a far quest gate, or a price many times the bank.
        const gate = s.gates.find(x => x.kind === 'npc' && x.ok === false), hl = s.lines.find(l => l.item === 'Honey');
        s.far = !!((gate && gate.n - gate.have > 40) || (hl && !hl.unknown && hl.need > 8 * Math.max(1, hl.own)));
      } else { s.lines = []; s.parts = []; s.progress = 1; s.complete = true; }
      specs.push(s);
    }
    for (const o of E.objectives(P)) if (!o.done && ['donate', 'use', 'feed'].includes(o.r.kind) && G.items[o.r.item] && o.left) {
      // A hand-in that is already part of a goal's questline is counted there.
      const inChain = specs.some(s => (s.chains || []).some(c => c.quests.some(q => q.id === o.q.id)) || s.quest?.id === o.q.id);
      if (!inChain) add(claims[o.r.item] ||= {}, `${o.q.name} (active quest)`, o.left);
    }
    for (const [item, n] of ent(P.reserve || {})) if (n) add(claims[item] ||= {}, 'Your reserve', n);
    const farT = new Set(specs.filter(x => x.far).map(x => x.title)), isFar = k => farT.has(k) || [...farT].some(t => k.endsWith('quests for ' + t));
    const conflicts = [], shared = [];
    for (const [item, by] of ent(claims)) {
      const total = sum(Object.values(by)), own = P.inv[item];
      if (keys(by).length < 2) continue;
      const near = sum(ent(by).filter(([k]) => !isFar(k)).map(x => x[1])), nNear = keys(by).filter(k => !isFar(k)).length;
      const row = { item, by, total, own, near, gap: E.known(own) ? total - own : null, now: E.known(own) && nNear > 1 && own < near };
      (E.known(own) && own < total ? conflicts : shared).push(row);
    }
    conflicts.sort((a, b) => b.now - a.now || b.gap / b.total - a.gap / a.total);
    const short = {};
    for (const [item, by] of ent(claims)) { const own = P.inv[item], gap = sum(Object.values(by)) - (E.known(own) ? own : 0); const near = sum(ent(by).filter(([k]) => !isFar(k)).map(x => x[1])), nearGap = Math.max(0, near - (E.known(own) ? own : 0)); if (gap > 0) short[item] = { gap, nearGap, by, unknown: !E.known(own), own }; }
    const spare = {};
    for (const [item, own] of ent(P.inv)) if (E.known(own)) spare[item] = Math.max(0, own - sum(Object.values(claims[item] || {})));
    const pays = {};
    for (const x of specs) for (const c of x.chains || []) for (const q of c.quests) for (const [k, v] of ent(q.rewards)) if (v > 0 && k !== 'Honey') (pays[k] ||= { n: 0, npc: c.npc }).n += v;
    const linked = {};
    for (const x of specs) if (!x.owned) { for (const c of x.chains || []) for (const q of c.quests) linked[q.id] = 2; if (x.quest) linked[x.quest.id] = 2; }
    for (const aq of P.quests) { const q = E.questById[aq.id]; if (q && specs.some(x => !x.owned && x.gates.some(y => y.kind === 'npc' && y.npc === q.npc && y.ok === false))) linked[aq.id] = Math.max(linked[aq.id] || 0, 1.5); }
    return { specs, claims, conflicts, shared, short, spare, linked, isFar, pays };
  };

  // ---------- crafting ----------
  E.craft = (item, qty, pool) => {
    const free = { ...pool }, crafts = {}, missing = {}, uses = {}, unknown = new Set();
    (function make(it, n, depth) {
      const r = G.recipes[it];
      for (const [ing, per] of ent(r.in)) {
        const need = per * n, av = E.known(free[ing]) ? free[ing] : 0;
        if (!E.known(pool[ing])) unknown.add(ing);
        const take = Math.min(av, need);
        if (take) { free[ing] = av - take; add(uses, ing, take); }
        const rest = need - take;
        if (rest > 0) { if (G.recipes[ing] && depth < 6) { make(ing, rest, depth + 1); } else add(missing, ing, rest); }
      }
      add(crafts, it, n);
    })(item, qty, 0);
    const jobs = sum(Object.values(crafts));
    return { item, qty, crafts, missing, uses, unknown: [...unknown], minutes: jobs * 5, jobs, ok: !keys(missing).length };
  };
  E.maxCraft = (item, pool, cap = 9999) => {
    if (!G.recipes[item]) return 0;
    let lo = 0, hi = cap;
    while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (E.craft(item, m, pool).ok) lo = m; else hi = m - 1; }
    return lo;
  };

  // ---------- acquisition methods ----------
  const BASE = { craft: 70, planter: 55, quest: 50, dispenser: 55, shop: 50, boss: 42, mob: 40, robo: 38, sprout: 38, memory: 38, ant: 36, shrine: 34, leaf: 26, field: 24, cub: 24, sticker: 14, code: 12, event: 10, robux: 6, other: 24 };
  const RARE = { guaranteed: 25, 'very common': 18, common: 14, uncommon: 2, rare: -8, 'very rare': -16, 'extremely rare': -24, 'extremely low': -24, 'exceptionally rare': -28, 'exceptionally low': -28, 'unfathomably rare': -34, 'nearly impossible': -38 };
  const LABEL = { craft: 'Blender', planter: 'Planter', quest: 'Quest', dispenser: 'Dispenser', shop: 'Shop', boss: 'Boss', mob: 'Mob', robo: 'Robo Bear', sprout: 'Sprout', memory: 'Memory Match', ant: 'Ant Challenge', shrine: 'Wind Shrine', leaf: 'Leaves & sparkles', field: 'Field', cub: 'Cub Buddy', sticker: 'Sticker Stack', code: 'Code', event: 'Seasonal', robux: 'Robux', other: 'Other', condenser: 'Nectar Condenser' };
  E.tagLabel = t => LABEL[t] || t;
  const STYLE = { macro: { planter: 14, field: 10, mob: 8, craft: 4, memory: -8, boss: -4, ant: -6, robo: -6, leaf: -6, shrine: -2 }, manual: { boss: 8, mob: 4, memory: 6, robo: 6, ant: 6, leaf: 6, field: -4, sprout: 4 }, mixed: { planter: 8, field: 4, mob: 4 } };
  const mentions = (text, name) => (name === 'Werewolf' && /werewol(f|ves)/i.test(text)) || new RegExp('\\b' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + '(?:e?s)?\\b', 'i').test(text);
  E.mobMentions = text => keys(G.mobs).filter(m => !G.mobs[m].gone && mentions(text, m));

  E.methods = (P, item, opts = {}) => {
    const A = opts.alloc || E.allocate(P), need = opts.need ?? (A.short[item]?.nearGap || A.short[item]?.gap) ?? 1, out = [], bees = E.beeCount(P), obs = E.objectives(P).filter(o => !o.done);
    const other = keys(A.short).filter(k => k !== item && k !== 'Honey');
    const push = m => {
      if (out.some(o => o.key === m.key)) return;
      m.access ||= { ok: true };
      let s = BASE[m.tag] ?? 24;
      s += RARE[m.rare] || 0;
      s += (STYLE[P.style.mode] || {})[m.tag] || 0;
      m.syn ||= [];
      s += Math.min(3, m.syn.length) * 9;
      s += m.boost || 0;
      if (m.access.ok === false) s -= 60;
      if (m.access.ok === null) s -= 8;
      m.score = Math.max(0, Math.round(s));
      out.push(m);
    };
    // 1. Blender
    if (G.recipes[item]) {
      const max = E.maxCraft(item, A.spare, Math.max(need, 1)), plan = E.craft(item, Math.max(1, need), A.spare), access = { ok: E.canReach(P, 15) ? true : false, why: "Blender is inside the Badge Bearer's Guild (15 bees)" };
      push({ key: 'craft', tag: 'craft', title: max >= need ? `Craft ${need.toLocaleString('en-US')} in the Blender now` : max > 0 ? `Craft ${max.toLocaleString('en-US')} in the Blender now` : 'Craft in the Blender', detail: 'Per 1: ' + ent(G.recipes[item].in).map(([k, v]) => `${v} ${E.plural(k, v)}`).join(' + '), plan, max, access, boost: max >= need ? 40 : max > 0 ? 25 : -6, src: G.recipes[item].src, fact: true });
    }
    // 2. Quests that pay it out
    for (const aq of P.quests) { const q = E.questById[aq.id]; if (q && q.rewards[item] > 0) { const st = E.questState(P, aq); push({ key: 'q' + q.id, tag: 'quest', title: `Finish ${q.name}`, detail: `${q.npc} pays ${q.rewards[item]}. ${st.done}/${st.total} objectives done.`, rare: 'guaranteed', syn: ['Active quest'], boost: st.pct * 20 + (q.rewards[item] / Math.max(1, need) < 0.1 ? -28 : 15), src: q.src, fact: true, q: q.rewards[item] }); } }
    for (const npc of ['Spirit Bear', 'Science Bear', 'Dapper Bear', 'Panda Bear', 'Mother Bear', 'Onett']) {
      const d = E.doneCount(P, npc); if (!E.known(d)) continue;
      const nx = G.quests.filter(q => q.npc === npc && !q.repeat && q.order > d && q.rewards[item] > 0 && !P.quests.some(a => a.id === q.id)).sort((a, b) => a.order - b.order).slice(0, 2);
      for (const q of nx) push({ key: 'q' + q.id, tag: 'quest', title: `${npc}: ${q.name}`, detail: `Quest ${q.order} pays ${q.rewards[item]}. ${q.order - d - 1 ? `${q.order - d - 1} quests before it.` : 'Next in line.'}`, rare: 'guaranteed', boost: -8 * Math.min(4, q.order - d - 1) + (q.rewards[item] / Math.max(1, need) < 0.1 ? -22 : 10), src: q.src, fact: true, q: q.rewards[item] });
    }
    // 3. Planters
    for (const pn of E.planterNames) {
      const e = G.equipment[pn], pl = e.planter; if (!pl || e.gone) continue;
      const own = P.planters[pn] > 0, g = pl.guaranteed?.[item], bonus = (pl.bonus || []).find(b => b[0] === item), oth = (pl.other || []).find(b => b[0] === item), sp = G.planterSpecials.filter(s => s.item === item && mentions(s.text, pn));
      if (!g && !bonus && !sp.length && !oth) continue;
      if (!own && !g && !sp.length) continue;
      const bits = [];
      if (g) bits.push(`${g} guaranteed at full growth`);
      if (bonus) bits.push('bonus drop' + (bonus[1] ? ` (${bonus[1].toLowerCase()})` : ''));
      if (!g && !bonus && oth) bits.push('possible drop' + (oth[1] ? ` (${oth[1].toLowerCase()})` : ''));
      for (const s of sp.slice(0, 2)) bits.push(s.text.replace(/\.$/, ''));
      push({ key: 'pl' + pn, tag: 'planter', title: pn, detail: bits.join('; ') + `. Grows in about ${pl.hours}h${pl.growBonus && pl.growBonus !== '-' ? `, ${pl.growBonus}` : ''}`, rare: g ? 'guaranteed' : bonus ? 'common' : 'rare', access: own ? { ok: true } : { ok: false, why: 'You have not marked this planter as owned' }, boost: sp.some(s => /guarantee|makes it drop/i.test(s.text)) ? 10 : 0, src: e.src, fact: true, planter: pn });
    }
    // 4. Condensed nectar vials
    const vm = item.match(/^(Refreshing|Comforting|Satisfying|Motivating|Invigorating) Vial$/);
    if (vm) push({ key: 'cond', tag: 'condenser', title: `Condense 12h of ${vm[1]} Nectar`, detail: `Nectar Condenser turns 12 hours of nectar into one vial. Plant in: ${E.fieldNames.filter(f => G.fields[f].nectar === vm[1]).join(', ')}.`, rare: 'guaranteed', access: E.beeKnown(P) ? { ok: bees >= 35, why: 'Nectar Condenser needs 35 bees' } : { ok: null, why: 'Needs 35 bees' }, boost: 35, src: ['Nectar Condenser', 0], fact: true });
    // 5. Wiki "Ways to Obtain" lines
    const it = G.items[item];
    for (const o of it?.obtain || []) {
      if (o.tag === 'craft' || (o.tag === 'planter' && out.some(x => x.planter && mentions(o.text, x.planter)))) continue;
      if (vm && /condens/i.test(o.text)) continue;
      const parts = o.text.split(' → '), own = parts[parts.length - 1], text = own.length < 34 && parts.length > 1 ? `${own} (${parts[0].replace(/^As (a|an) /i, '').replace(/[.:]$/, '').toLowerCase()})` : own;
      const fs = E.fieldNames.filter(f => o.text.includes(f)), gates = fs.map(f => G.fields[f].bees).filter(b => b > 0);
      let access = { ok: true };
      if (o.tag === 'robux' && !P.style.robux) continue;
      if (o.tag === 'shrine') access = E.beeKnown(P) ? { ok: bees >= 35, why: 'Wind Shrine needs 35 bees' } : { ok: null, why: 'Needs 35 bees' };
      else if (gates.length && E.beeKnown(P) && Math.min(...gates) > bees) access = { ok: false, why: `Field needs ${Math.min(...gates)} bees` };
      else if (o.tag === 'event') access = { ok: null, why: 'Seasonal. Check whether the event is live.' };
      else if (o.tag === 'code') access = { ok: null, why: 'Codes expire. Check before relying on it.' };
      else if (o.tag === 'sticker') access = { ok: null, why: 'Needs that specific sticker' };
      else if (o.tag === 'robo' && !P.flags.robo) access = { ok: null, why: 'Robo Bear Challenge access not confirmed' };
      if (o.tag === 'quest') {
        const hit = G.quests.find(q => !q.repeat && q.name.length > 4 && own.includes(q.name));
        if (hit) { if (P.quests.some(a => a.id === hit.id)) continue; const d = E.doneCount(P, hit.npc); if (E.known(d) && d >= hit.order) continue; if (out.some(x => x.key === 'q' + hit.id)) continue; if (!E.known(d)) access = { ok: null, why: 'Not sure you have reached this quest' }; }
        const nth = own.match(/(\d+)(?:st|nd|rd|th) quest/), who = own.match(/(Brown|Spirit|Dapper|Polar|Black|Science|Panda|Mother) Bear/);
        if (nth && who) { const d = E.doneCount(P, who[0]); if (E.known(d) && d >= +nth[1]) continue; }
      }
      const syn = [];
      for (const f of fs) if (obs.some(x => x.r.field === f)) syn.push(`Active quest in ${f}`);
      for (const m of E.mobMentions(o.text)) for (const x of obs) if (x.r.kind === 'mob' && mentions(x.r.what || '', m)) syn.push(`${x.q.name} wants ${m} kills`);
      push({ key: o.text, tag: o.tag, title: text, detail: '', rare: o.rare, access, syn: [...new Set(syn)], src: it.src, fact: true, q: o.q });
    }
    // 6. Field tokens not already listed in prose
    const tok = item.toLowerCase().replace(/s$/, '');
    const tf = E.fieldNames.filter(f => G.fields[f].tokens.toLowerCase().includes(tok) && E.canReach(P, G.fields[f].bees));
    if (tf.length && !out.some(o => o.tag === 'field')) {
      const syn = []; for (const f of tf) if (obs.some(x => x.r.field === f)) syn.push(`Active quest in ${f}`);
      push({ key: 'field', tag: 'field', title: `Token spawns while farming ${tf.slice(0, 4).join(', ')}`, detail: '', syn: [...new Set(syn)], src: G.fields[tf[0]].src, fact: true });
    }
    for (const m of out) { const mult = other.filter(x => m.tag !== 'craft' && m.planter && ((G.equipment[m.planter].planter.guaranteed || {})[x] || (G.equipment[m.planter].planter.bonus || []).some(b => b[0] === x))); if (mult.length) { m.syn.push('Also drops ' + mult.join(', ')); m.score += 6 * Math.min(2, mult.length); } }
    return out.sort((a, b) => b.score - a.score);
  };

  // How strong each pollen colour is for this player. The in-game stat sheet wins because it already includes
  // gear, amulets and gifted bonuses. Without it, add up what we know they own.
  E.colors = P => {
    const C = ['White', 'Red', 'Blue'], st = P.stats || {};
    if (C.every(c => E.known(st[c]))) return { from: 'stats', White: st.White, Red: st.Red, Blue: st.Blue, parts: [] };
    const addv = { White: 100, Red: 100, Blue: 100 }, mul = { White: 1, Red: 1, Blue: 1 }, parts = [];
    const read = (label, text) => {
      for (const m of String(text || '').matchAll(/([+x])\s*(\d+(?:\.\d+)?)\s*(%?)\s*(White|Red|Blue)(?:\s+(?:Pollen|pollen)|(?=[,;]| and))/gi)) { const c = m[4][0].toUpperCase() + m[4].slice(1).toLowerCase(); if (m[1] === 'x') mul[c] *= +m[2]; else addv[c] += +m[2]; parts.push(`${label}: ${m[1]}${m[2]}${m[3]} ${c.toLowerCase()} pollen`); }
    };
    for (const n of Object.values(P.equipped || {})) if (G.equipment[n]) for (const s of G.equipment[n].stats) read(n, s);
    for (const a of P.amulets || []) read(a.name, (a.stats || '').replace(/(\+\d+%) (blue|white|red), /gi, '$1 $2 pollen, '));
    for (const b of new Set((P.hive.cells || []).filter(c => c?.g).map(c => c.b))) read('Gifted ' + b, G.bees[b]?.bonus);
    return { from: parts.length ? 'gear' : 'none', White: addv.White * mul.White, Red: addv.Red * mul.Red, Blue: addv.Blue * mul.Blue, parts };
  };
  E.respawn = (P, t) => { const g = (P.hive.cells || []).some(c => c?.g && c.b === 'Vicious Bee'); return g && /\(([^)]*)(?:with|if)[^)]*Vicious/i.test(t) ? 'Gifted Vicious Bee active: ' + t : t; };
  // ---------- mutations ----------
  E.mutMax = (id, lvl) => { const m = G.mutations.find(x => x.id === id); if (!m) return null; const v = m.max[0] + (m.max[1] - m.max[0]) * ((Math.max(1, Math.min(25, lvl || 25)) - 1) / 24); return Math.round(v / m.step) * m.step; };
  E.mutText = (id, v) => { const m = G.mutations.find(x => x.id === id); if (!m) return id || ''; if (!E.known(v)) return (m.op === 'Mul' ? '% ' : '+ ') + m.name; return m.op === 'Mul' ? `+${Math.round((v - 1) * 100)}% ${m.name}` : m.step < 1 ? `+${Math.round(v * 100)}% ${m.name}` : `+${v} ${m.name}`; };
  // ---------- fields: what advances several things at once ----------
  E.fieldRank = (P, A = E.allocate(P)) => {
    const obs = E.objectives(P).filter(o => !o.done), rows = [], cs = E.colors(P);
    for (const f of E.fieldNames) {
      const d = G.fields[f], reach = E.canReach(P, d.bees);
      if (!reach) continue;
      const hits = [];
      for (const o of obs) {
        const r = o.r;
        if (r.field === f) hits.push({ w: 30, o, label: E.reqText(r, o.need), quest: o.q.name, kind: 'direct', left: o.left, pct: o.pct });
        else if (!r.field && (r.kind === 'pollen' || r.kind === 'goo') && r.color) { const share = d[r.color.toLowerCase()] || 0; if (share >= 0.3) hits.push({ w: 10 * Math.min(1, share), o, label: E.reqText(r, o.need), quest: o.q.name, kind: 'color', share, left: o.left, pct: o.pct }); }
        else if (!r.field && (r.kind === 'pollen' || r.kind === 'goo')) hits.push({ w: 3, o, label: E.reqText(r, o.need), quest: o.q.name, kind: 'any', left: o.left, pct: o.pct });
        else if (r.kind === 'mob') { for (const m of E.mobsIn(f)) if (mentions(r.what || '', m)) { hits.push({ w: 12, o, label: E.reqText(r, o.need), quest: o.q.name, kind: 'mob', mob: m, left: o.left, pct: o.pct }); break; } }
        else if (r.kind === 'token' && r.item && r.what !== 'Honey' && !r.from && d.tokens.toLowerCase().includes(String(r.what || r.item).toLowerCase().replace(/s$/, ''))) hits.push({ w: 9, o, label: E.reqText(r, o.need), quest: o.q.name, kind: 'token', left: o.left, pct: o.pct });
      }
      const mats = keys(A.short).filter(i => i !== 'Honey' && A.short[i].nearGap > 0 && d.tokens.toLowerCase().includes(i.toLowerCase().replace(/s$/, '')));
      const tot = d.white + d.red + d.blue || 1, rel = (d.white * cs.White + d.red * cs.Red + d.blue * cs.Blue) / tot / Math.max(cs.White, cs.Red, cs.Blue), col = P.style.color, fit = cs.from !== 'none' ? rel : col && d[col.toLowerCase()] >= 0.3 ? 1 : 0.5;
      const fans = [...new Set((P.hive.cells || []).filter(c => c && G.bees[c.b]?.likes.includes(f)).map(c => c.b))];
      for (const h of hits) { const l = A.linked[h.o.q.id]; if (l) { h.w *= l; h.linked = true; } }
      const score = sum(hits.map(h => h.w)) + mats.length * 6 + fit * 14 + Math.min(3, fans.length);
      rows.push({ field: f, d, fans, hits: hits.sort((a, b) => b.w - a.w), mats, fit, score: Math.round(score), direct: hits.filter(h => h.kind === 'direct').length });
    }
    return rows.sort((a, b) => b.score - a.score);
  };
  E.mobsIn = f => keys(G.mobs).filter(m => !G.mobs[m].gone && !G.mobs[m].event && G.mobs[m].where.includes(f) && !/^(All|Any|Every)/.test(G.mobs[m].where));

  // ---------- planters ----------
  const colorOK = (d, c) => (d[c] || 0) >= 0.3;
  E.planterScore = (P, A, pn, f) => {
    const pl = G.equipment[pn].planter, d = G.fields[f], why = []; let s = 0;
    const want = Object.fromEntries(ent(A.short).filter(([k]) => k !== 'Honey').map(([k, v]) => [k, v.gap]));
    for (const i of keys(want)) {
      const sh = A.short[i], w = (sh.nearGap ? 14 : 4) * (sh.unknown ? 0.4 : 1);
      if (pl.guaranteed?.[i]) { s += w; why.push({ t: `Guaranteed ${i}`, fact: true }); }
      else if ((pl.bonus || []).some(b => b[0] === i)) { s += w * 0.6; why.push({ t: `${i} bonus drop`, fact: true }); }
      for (const sp of G.planterSpecials) if (sp.item === i && sp.text.includes(f)) {
        const named = E.planterNames.filter(n => mentions(sp.text, n));
        if (named.length && !named.includes(pn)) continue;
        if (!named.length && !/planters?\b/i.test(sp.text)) continue;
        const sure = /guarantee|makes it drop|rewards|drops \d/i.test(sp.text) && !/rare chance/i.test(sp.text);
        s += sure ? w * 1.2 : w * 0.4; why.push({ t: sp.text.replace(/\.$/, ''), fact: true });
      }
      const blue = d.color === 'Blue', red = d.color === 'Red';
      if ((i === 'Blue Extract' && blue) || (i === 'Red Extract' && red)) { s += w / 3; why.push({ t: `${d.color} fields can add ${i}s`, fact: true }); }
      const v = i.match(/^(\w+) Vial$/);
      if (v && d.nectar === v[1]) { s += w; why.push({ t: `${v[1]} Nectar toward a vial`, fact: true }); if (pl.nectar.includes(v[1])) { s += 4; } }
    }
    const gb = pl.growBonus || ''; let fast = false;
    const cm = gb.match(/(red|blue|white) flowers/i);
    if (cm) fast = colorOK(d, cm[1].toLowerCase()); else if (/5 Bee Zone/i.test(gb)) fast = d.bees === 5; else if (/Starting Zone/i.test(gb)) fast = d.bees === 0; else if (gb.includes(f)) fast = true;
    if (fast) { s += 8; why.push({ t: 'Grows faster here', fact: true }); }
    for (const o of E.objectives(P)) if (!o.done) {
      if (o.r.kind === 'nectar') { const nm = o.r.text.match(/(Refreshing|Comforting|Satisfying|Motivating|Invigorating)/); if (!nm || nm[1] === d.nectar) { s += 12; why.push({ t: `${o.q.name}: ${E.reqText(o.r, o.need)}` }); } }
      else if (o.r.kind === 'token' && /planter/i.test(o.r.from || '') && (!o.r.field || o.r.field === f)) { const drops = !o.r.item || pl.guaranteed?.[o.r.item] || (pl.bonus || []).some(b => b[0] === o.r.item) || (pl.other || []).some(b => b[0] === o.r.item); if (drops) { s += o.r.field ? 14 : 5; why.push({ t: `${o.q.name}: ${E.reqText(o.r, o.need)}` }); } }
      else if (o.r.field === f && ['pollen', 'goo'].includes(o.r.kind)) { s += 4; if (!why.some(w => w.stand)) why.push({ t: `You will be farming here for ${o.q.name}`, stand: true }); }
    }
    return { pn, f, score: Math.round(s), why, hours: pl.hours, fast, nectar: d.nectar };
  };
  E.planterPlan = (P, A = E.allocate(P)) => {
    const own = E.planterNames.filter(n => P.planters[n] > 0 && G.equipment[n].planter && !G.equipment[n].gone), all = [];
    for (const pn of own) for (const f of E.fieldNames) if (!/Ant Field|Hub Field/.test(f) && E.canReach(P, G.fields[f].bees)) all.push(E.planterScore(P, A, pn, f));
    all.sort((a, b) => b.score - a.score || a.hours - b.hours);
    const pick = [], up = new Set(), uf = new Set();
    for (const x of all) { if (pick.length === 3) break; if (up.has(x.pn) || uf.has(x.f)) continue; pick.push(x); up.add(x.pn); uf.add(x.f); }
    return { pick, all, own };
  };

  // ---------- hive ----------
  E.hive = P => {
    const cells = (P.hive.cells || []).filter(Boolean), n = cells.length, out = { n, tips: [], color: { Red: 0, Blue: 0, Colorless: 0 }, rarity: {}, types: {}, gifted: 0, bonuses: [] };
    for (const c of cells) { const b = G.bees[c.b]; if (!b) continue; add(out.color, b.color, 1); add(out.rarity, b.rarity, 1); add(out.types, c.b, 1); if (c.g) { out.gifted++; if (!out.bonuses.some(x => x.bee === c.b)) out.bonuses.push({ bee: c.b, bonus: b.bonus, src: b.src }); } }
    const lv = cells.map(c => c.l).filter(E.known);
    out.avg = lv.length ? sum(lv) / lv.length : null; out.max = lv.length ? Math.max(...lv) : null; out.min = lv.length ? Math.min(...lv) : null;
    out.main = n ? ent(out.color).sort((a, b) => b[1] - a[1])[0] : null;
    const types = keys(out.types);
    out.missing = keys(G.bees).filter(b => !types.includes(b));
    out.partial = n < E.beeCount(P);
    if (P.stats && ['White', 'Red', 'Blue'].every(c => E.known(P.stats[c]))) { const o = ['White', 'Red', 'Blue'].sort((a, b) => P.stats[b] - P.stats[a]); out.tips.push({ t: `Your stat sheet gathers ${o[0].toLowerCase()} best: ${o.map(c => `${c} ${P.stats[c]}%`).join(', ')}`, why: P.style.color && o[0] !== P.style.color ? `You are aiming for ${P.style.color.toLowerCase()}, which sits at number ${o.indexOf(P.style.color) + 1}. Until that changes, ${o[0].toLowerCase()}-heavy fields are the better place to farm raw pollen.` : 'Fields with that color pay the most raw pollen for you.', kind: 'est' }); }
    if (!n) return out;
    const tip = (t, why, kind, src, act) => out.tips.push({ t, why, kind, src, act });
    const col = P.style.color, giftTypes = out.bonuses.length;
    out.giftTypes = giftTypes;
    out.mutated = cells.filter(c => c.m).length;
    // Facts that hold even for a partly filled hive
    const tier = G.starTiers.find(s => s.types > giftTypes), have = [...G.starTiers].reverse().find(s => s.types <= giftTypes);
    out.star = { have, next: tier };
    if (tier) tip(`${giftTypes} gifted type${giftTypes === 1 ? '' : 's'} marked${have ? `, enough for a ${have.name}` : ''}`, `${tier.name} needs ${tier.types} gifted types discovered and ${E.fmt(tier.honey)} Honey, so ${tier.types - giftTypes} more to mark or find. Two gifted bees of the same type count once.`, 'fact', ['Star Amulet', 0]);
    const notG = types.filter(t => !out.bonuses.some(y => y.bee === t) && G.bees[t].bonus);
    out.ungifted = notG;
    if (notG.length) { const rank = t => (out.types[t] > 1 ? 1 : 0) + (col && G.bees[t].color === col ? 3 : 0) + (G.bees[t].color === 'Colorless' ? 1 : 0); const list = [...notG].sort((p, q) => rank(q) - rank(p)).slice(0, 4); tip(`Not gifted yet: ${list.map(t => `${t} (${G.bees[t].bonus.replace(/\.$/, '')})`).join('; ')}`, 'Gifting one of a type turns its bonus on for your whole hive. A second gifted one of the same type adds nothing to that bonus.', 'fact', ['Gifted Bee', 0]); }
    const risk = cells.filter(c => c.g || c.m).length;
    if (risk) tip(`Protect your ${risk} gifted or mutated bee${risk > 1 ? 's' : ''}`, 'Using Royal Jelly or an egg on one will almost certainly lose the gift or mutation.', 'fact', ['Mutation', 0]);
    if (out.partial) { tip(`${n} of ${E.beeCount(P)} bees placed`, 'Add the rest for color share, missing types and leveling advice. Beeline holds those back rather than guess from part of a hive.', 'info'); return out; }
    if (col) { const share = (out.color[col] || 0) / n, key = col === 'White' ? 'Colorless' : col; const s2 = (out.color[key] || 0) / n; tip(`${Math.round(s2 * 100)}% of your hive is ${key.toLowerCase()}`, `${out.color[key] || 0} of ${n} bees match the ${col.toLowerCase()} direction you picked. Colorless bees stay useful in any hive, so treat this as a direction, not a target.`, 'est'); }
    const want = keys(G.bees).filter(t => !types.includes(t) && G.bees[t].rarity !== 'Event' && (!col || G.bees[t].color === (col === 'White' ? 'Colorless' : col)));
    if (want.length && n < 45) tip(`Not in your hive: ${want.slice(0, 6).join(', ')}`, 'New types count toward discovery requirements, and each one gifted adds its own hive bonus.', 'est');
    const low = cells.filter(c => E.known(c.l) && out.avg && c.l <= out.avg - 2);
    if (low.length) tip(`${low.length} bee${low.length > 1 ? 's are' : ' is'} 2 or more levels behind your average of ${out.avg.toFixed(1)}`, `Feed first: ${[...new Set(low.map(c => `${c.b} (${c.l})`))].slice(0, 4).join(', ')}. Low levels need far less bond.`, 'fact', ['Bond', 0]);
    if (out.avg != null) { const row = G.bond.find(r => r[0] === Math.round(out.avg) + 1); if (row) tip(`Level ${row[0]} costs ${E.fmt(row[1])} bond per bee`, `About ${E.fmt(row[1] / 10)} plain Treats each, before bond bonuses. A favorite treat counts double.`, 'fact', ['Bond', 0]); }
    return out;
  };
  // ---------- advice from player guides ----------
  // Only tips a named guide gives and whose mechanics the vault supports. Shown apart from wiki facts.
  const GUIDE = { order: ['Item Level Gaming item order, Dec 2025', 'https://itemlevel.net/best-item-order-in-roblox-bee-swarm-simulator/'], red: ['Item Level Gaming red hive guide, Aug 2023', 'https://itemlevel.net/bee-swarm-simulator-red-hive-complete-guide/'], star: ['U7BUY Star Treat guide, Jul 2026', 'https://www.u7buy.com/blog/which-bee-should-get-your-star-treat-in-bee-swarm-simulator/'] };
  E.guides = P => {
    const n = E.beeCount(P), o = [], own = x => !!P.owned[x], hive = P.hive.cells || [], has = b => hive.some(c => c?.b === b), gift = b => hive.some(c => c?.b === b && c.g), t = (text, why, g, check) => o.push({ t: text, why, by: GUIDE[g], check });
    if (!n) return o;
    if (n < 25) t('Grow to 25 bees before saving for gear', 'Guides rush the Mountain Top Shop because its mask, boots and belt come as a set.', 'order', ['Lion Bee Gate', 0]);
    if (n >= 25) { const miss = ["Beekeeper's Boots", "Beekeeper's Mask", 'Mondo Belt Bag'].filter(x => !own(x)); const better = { "Beekeeper's Boots": 'boots', "Beekeeper's Mask": 'hat', 'Mondo Belt Bag': 'belt' }; const real = n > 40 ? [] : miss.filter(x => { const w = P.equipped[better[x]]; return !w || (G.equipment[w]?.cost.Honey || 0) < G.equipment[x].cost.Honey; }); if (real.length) t(`Get ${real.join(', ')} first`, 'The usual first buys at 25 bees, before more hive slots.', 'order', ["Beekeeper's Boots", 0]); else if (n < 33) t('Add hive slots up to about 33 bees next', 'Suggested once the Mountain Top set is done, before Porcelain gear.', 'order', ['Hive Slot', 0]); else if (n < 45 && own('Coconut Canister') !== true) t('Keep adding slots toward 45 before Coconut gear', 'The guide buys slots ahead of the Coconut set.', 'order', ['Hive Slot', 0]); }
    if (n >= 10 && n < 42 && !P.planters['Red Clay Planter']) t('Make Red Clay your first permanent planter', 'It guarantees Soft Wax, which later crafts use a lot.', 'order', ['Red Clay Planter', 0]);
    const treat = P.inv['Star Treat'] > 0, pick = ['Tabby Bee', 'Photon Bee'].find(b => has(b) && !gift(b));
    if (pick && (treat || n >= 25)) t(`${treat ? 'Use your Star Treat' : 'Aim your next Star Treat'} on ${pick}`, pick === 'Tabby Bee' ? 'Two guides agree on Tabby first. Pick Photon instead if converting pollen is your bottleneck.' : 'Second in both guides, after Tabby.', 'star', [pick, 0]);
    const dupG = hive.filter(c => c?.g).map(c => c.b).filter((b, i, a) => a.indexOf(b) !== i);
    if (dupG.length && treat) t(`Do not spend a Star Treat on a second ${dupG[0]}`, 'A repeated gifted type does not stack its hive bonus.', 'star', ['Gifted Bee', 0]);
    const gt = new Set(hive.filter(c => c?.g).map(c => c.b)).size;
    if (n >= 30 && !/supreme star/i.test((P.amulets || []).map(a => a.name).join())) t(`Work toward 40 gifted types${gt ? ` (${gt} marked)` : ''}`, 'Guides hold off on one hive color until the Supreme Star Amulet, and 40 types is its requirement.', 'order', ['Star Amulet', 0]);
    const share = hive.filter(c => c && G.bees[c.b]?.color === (P.style.color === 'White' ? 'Colorless' : P.style.color)).length / Math.max(1, hive.filter(Boolean).length);
    if ((P.style.color === 'Red' || P.style.color === 'White') && !(n >= 48 && share > 0.5)) t(`${P.style.color} is usually a late switch`, `The guide starts blue and changes to ${P.style.color.toLowerCase()} near 50 bees with a well gifted and mutated hive, because it costs far more. If you love ${P.style.color.toLowerCase()}, keep going and expect a slower climb.`, 'order');
    if (P.style.color === 'Red' && n >= 35 && hive.filter(c => c && /Precise|Spicy/.test(c.b)).length < 8) t('Precise and Spicy Bees are the late red core', 'An endgame red hive runs about 12 Precise and 10 Spicy. Do not chase those counts yet.', 'red', ['Precise Bee', 0]);
    if (!own('Petal Belt') && n >= 35) t(own('Petal Wand') ? 'Petal Belt is the natural next Spirit Petal' : 'Choose your first Spirit Petal carefully', own('Petal Wand') ? 'You already have the wand, and the belt adds 50% capacity.' : 'Guides disagree: belt first or wand first. Both cost one petal and only three exist.', 'order', ['Petal Belt', 0]);
    return o;
  };
  E.nextSlot = P => { const cur = Math.max(25, P.hive.slots || 25); return cur >= 50 ? null : { n: cur + 1, cost: G.slots[cur - 25] }; };

  // ---------- where am I ----------
  E.stage = P => {
    const n = E.beeCount(P), gates = [...new Map(G.gates.filter(g => g.bees).map(g => [g.bees, g])).values()].sort((a, b) => a.bees - b.bees);
    const open = gates.filter(g => n >= g.bees), next = gates.find(g => n < g.bees);
    return { bees: n, open: open[open.length - 1] || null, next, known: E.beeKnown(P) };
  };

  // ---------- plan ----------
  E.hours = (P, honey) => E.known(P.style.honeyHour) && P.style.honeyHour > 0 ? honey / P.style.honeyHour : null;
  E.plan = P => {
    const A = E.allocate(P), acts = [], fr = E.fieldRank(P, A), pp = E.planterPlan(P, A), goals = A.specs.filter(s => !s.owned);
    const act = a => acts.push({ conf: 'verified', serves: [], ...a });
    // Hand in finished quests
    for (const aq of P.quests) { const st = E.questState(P, aq); if (st.ready) { const q = E.questById[aq.id]; act({ kind: 'turnin', rank: 100, title: `Hand in ${q.name}`, why: `All ${st.total} objectives are done. Talk to ${q.npc}.`, serves: [q.npc], src: q.src, quest: q.id }); } }
    // Buy things that are fully covered
    for (const s of goals) if (s.complete && s.kind !== 'bee' && s.kind !== 'quest') {
      const hit = goals.filter(o => o !== s && o.lines.some(l => s.cost[l.item] && l.short > 0 && l.alone === 0)).map(o => o.title);
      act({ kind: 'buy', rank: 92, title: s.kind === 'item' ? `You have ${s.title}` : `Buy ${s.title}`, item: s.kind === 'item' ? s.goal.id : undefined, why: (s.maybe ? `Materials are ready. Confirm: ${s.gates.filter(x => x.ok === null).map(x => x.text).join(', ')}. ` : 'Every material and requirement is covered. ') + (hit.length ? `Buying it leaves ${hit.join(', ')} short.` : ''), serves: [s.title], src: s.src, goal: s.id });
    }
    // Affordable on its own, but a long-haul goal ranked higher is holding the materials
    for (const [i, s] of A.specs.entries()) if (!s.owned && !s.complete && s.lines.length && s.lines.every(l => !l.unknown && l.alone === 0) && s.gates.every(g => g.ok !== false)) { const above = A.specs.slice(0, i).filter(o => !o.owned && o.far && o.lines.some(l => l.take && s.cost[l.item])); if (above.length) act({ kind: 'reorder', rank: 90, title: `Move ${s.title} up`, why: `You can afford it now, but ${above.map(o => o.title).join(', ')} is a long haul and is ranked higher, so it is holding your ${s.lines.filter(l => l.short > 0).map(l => l.item).join(', ')}.`, serves: [s.title], conf: 'estimate', goal: s.id, above: above[0].id }); }
    // Craft what spare materials allow
    // Batches share one pool, so two steps never count the same ingredient.
    const pool = { ...A.spare };
    for (const [item, sh] of ent(A.short)) if (G.recipes[item] && !sh.unknown && sh.nearGap > 0) {
      const max = E.maxCraft(item, pool, sh.nearGap);
      if (max < 1) continue;
      const job = E.craft(item, max, pool);
      for (const [k, v] of ent(job.uses)) pool[k] -= v;
      act({ kind: 'craft', rank: 84 + (max >= sh.nearGap ? 6 : 0), title: `Blend ${max.toLocaleString('en-US')} ${E.plural(item, max)}`, why: `Covers ${max >= sh.nearGap ? 'all' : max.toLocaleString('en-US') + ' of'} ${sh.nearGap.toLocaleString('en-US')} missing using only spare materials. Queue time ${job.minutes} min.${A.pays[item] ? ` ${A.pays[item].npc}'s questline also pays ${A.pays[item].n} along the way, so you can wait if you would rather keep the ingredients.` : ''}`, serves: keys(sh.by), item, n: max, src: ['Blender', G.recipes[item].src[1]], plan: job });
    }
    // A gifted, mutated or leveled hive changes what is worth doing
    const hv = E.hive(P);
    for (const s of goals) if (s.kind === 'bee' && s.how && !s.luck) act({ kind: 'bee', rank: s.gifted ? 63 : 61, title: s.gifted ? `Gift your ${s.bee}` : `Get ${s.bee}`, why: s.how[0].t, serves: [s.title], src: s.how[0].src, goal: s.id, bee: s.bee });
    if (hv.star?.have && !(P.amulets || []).some(x => { const lv = ['Bronze', 'Silver', 'Gold', 'Diamond', 'Supreme'], m = x.name.match(/(Bronze|Silver|Gold|Diamond|Supreme) Star/); return m && lv.indexOf(m[1]) >= lv.indexOf(hv.star.have.name.split(' ')[0]); }) && (!E.known(P.inv.Honey) || P.inv.Honey >= hv.star.have.honey)) act({ kind: 'amulet', rank: 72, title: `Roll a ${hv.star.have.name}`, why: `You have ${hv.giftTypes} gifted types marked and it needs ${hv.star.have.types}. Costs ${E.fmt(hv.star.have.honey)} Honey at the Star Hall. Check it does not eat into your goals.`, serves: [], src: ['Star Amulet', 0] });
    // Best field session
    const top = fr.filter(r => r.hits.length)[0];
    if (top) { const qs = [...new Set(top.hits.filter(h => h.kind !== 'any').map(h => h.quest))]; act({ kind: 'field', rank: 80, title: `Farm ${top.field}`, why: `Moves ${top.hits.length} objective${top.hits.length > 1 ? 's' : ''}${qs.length ? ` in ${qs.slice(0, 3).join(', ')}` : ''}${top.mats.length ? `. Can also spawn ${top.mats.slice(0, 3).join(', ')}` : ''}.`, serves: qs, conf: 'estimate', field: top.field, src: top.d.src }); }
    // Planters
    if (pp.pick.length) act({ kind: 'planter', rank: 76, title: `Plant ${pp.pick.map(x => x.pn.replace(' Planter', '')).join(', ')}`, why: pp.pick.map(x => `${x.pn} in ${x.f}`).join('; ') + '.', serves: [], conf: 'estimate', planters: pp.pick, src: ['Planter', 0] });
    // Gates that block goals
    for (const s of goals) {
      for (const c of s.chains || []) if (c.quests.length) act({ kind: 'chain', rank: 74, title: `${c.npc}: ${c.quests.length} quest${c.quests.length > 1 ? 's' : ''} until ${c.item}`, why: `${s.title} cannot be crafted without it, and no other source is listed. You are on ${c.quests[0].name}.`, serves: [s.title], src: c.quests[0].src, chain: c, goal: s.id });
      for (const g of s.gates) if (g.kind === 'npc' && g.ok === false) act({ kind: 'gate', rank: s.far ? 56 : 66, title: `${g.npc}: ${(g.n - g.have).toLocaleString('en-US')} quests to go`, why: `${s.title} unlocks at ${g.n}. You have ${g.have}. Quests scale up as you go, so keep one running at all times.`, serves: [s.title], src: s.src, goal: s.id });
      if (s.luck) { const pet = s.gates.find(x => x.flag === 'petalDonated'); if (pet?.ok) act({ kind: 'luck', rank: 60, title: 'Donate Cloud Vials at the Wind Shrine', why: E.known(P.inv['Cloud Vial']) ? `You have ${P.inv['Cloud Vial']}. Each one is a Windy Bee chance, once per hour.` : 'Each one is a Windy Bee chance, once per hour. Tell Beeline how many you have.', serves: [s.title], src: ['Wind Shrine', 0] }); }
    }
    // Material bottlenecks
    const bottl = ent(A.short).filter(([k, v]) => k !== 'Honey' && !v.unknown && !E.questOnly(k)).map(([item, v]) => ({ item, ...v, far: !v.nearGap, want: v.nearGap || v.gap, ratio: (v.nearGap || v.gap) / ((v.nearGap || v.gap) + (v.own || 0)), n: keys(v.by).filter(k => !A.isFar(k)).length })).sort((a, b) => a.far - b.far || b.n - a.n || b.ratio - a.ratio);
    for (const b of bottl.slice(0, 5)) { const m = E.methods(P, b.item, { alloc: A, need: b.want }).filter(x => x.access.ok !== false)[0]; if (m && !(m.tag === 'craft' && m.max > 0)) act({ kind: 'material', rank: b.far ? 42 : 58 + Math.min(4, b.n) * 3, title: `Get ${b.want.toLocaleString('en-US')} ${E.plural(b.item, b.want)}`, why: E.clip(`Best fit: ${m.tag === 'planter' ? '' : E.tagLabel(m.tag) + '. '}${m.title}${m.detail && m.tag !== 'craft' ? ', ' + m.detail : ''}`, 210), serves: keys(b.by), conf: 'estimate', item: b.item, src: m.src }); }
    if (A.short.Honey && !A.short.Honey.unknown) { const hs = A.short.Honey, hg = hs.nearGap || hs.gap, h = E.hours(P, hg), who = keys(hs.by).filter(k => hs.nearGap ? !A.isFar(k) : A.isFar(k)); act({ kind: 'honey', rank: hs.nearGap ? 68 : 38, title: `Bank ${E.fmt(hg)} more Honey`, why: `${hs.nearGap ? '' : 'Your nearer goals are already covered. '}${who.join(' + ')} ${hs.nearGap ? `cost ${E.fmt(sum(who.map(k => hs.by[k])))} together` : 'is the long haul'}.${h ? ` At your rate that is about ${h < 48 ? h.toFixed(1) + ' hours' : (h / 24).toFixed(1) + ' days of play time'}.` : ' Add your honey per hour to see a time estimate.'}`, serves: who, conf: h ? 'estimate' : 'verified', src: null }); }
    // Nearly done objectives
    for (const o of E.objectives(P)) if (!o.done && o.pct >= 0.6) act({ kind: 'near', rank: 62 + o.pct * 10, title: `Finish: ${E.reqText(o.r, o.need)}`, why: `${o.q.name} is ${Math.floor(o.pct * 100)}% through this. ${E.fmt(o.left)} left.`, serves: [o.q.name], src: o.q.src });
    acts.sort((a, b) => b.rank - a.rank);
    return { alloc: A, acts, fields: fr, planters: pp, goals, bottlenecks: bottl, ask: E.questions(P, A), keep: E.keep(A) };
  };
  E.keep = A => ent(A.claims).filter(([k]) => k !== 'Honey').map(([item, by]) => ({ item, by, total: sum(Object.values(by)), own: undefined })).sort((a, b) => keys(b.by).length - keys(a.by).length);
  // Missing profile facts that would change the advice.
  E.questions = (P, A) => {
    const q = [], later = [];
    const blend = {};
    for (const [item, s] of ent(A.short)) if (G.recipes[item] && s.nearGap && !s.unknown) for (const ing of E.craft(item, s.nearGap, P.inv).unknown) (blend[ing] ||= []).push(item);
    for (const [ing, list] of ent(blend).sort((a, b) => b[1].length - a[1].length)) q.push({ t: `How many ${E.plural(ing, 2)} do you have?`, item: ing, why: `Decides whether the Blender can cover ${list.join(', ')}` });
    for (const [item, s] of ent(A.short)) if (s.unknown && item !== 'Honey' && !blend[item]) (s.nearGap ? q : later).push({ t: `How many ${E.plural(item, 2)} do you have?`, item, why: `Needed for ${keys(s.by)[0]}` });
    if (!E.known(P.inv.Honey)) q.unshift({ t: 'How much Honey do you have?', item: 'Honey', why: 'Every goal depends on it' });
    if (!E.beeKnown(P)) q.unshift({ t: 'How many bees do you have?', view: 'hive', why: 'Decides which fields and shops you can reach' });
    if (!E.known(P.style.honeyHour)) q.push({ t: 'What is your honey per hour?', view: 'me', why: 'Turns Honey gaps into time estimates' });
    if (P.beeCount && !(P.hive.cells || []).some(Boolean)) q.push({ t: 'Place your bees on the hive', view: 'hive', why: 'Unlocks hive, gifted bonus and field advice' });
    for (const s of A.specs) for (const g of s.gates) if (g.ok === null && (g.kind === 'npc' || g.kind === 'flag' || g.kind === 'text') && !s.owned) q.push({ t: g.text + '?', why: `Gate for ${s.title}`, flag: g.flag, npc: g.npc, view: g.npc ? 'quests' : undefined });
    return [...q, ...later];
  };

  // ---------- comparing gear ----------
  E.compare = (P, name) => {
    const e = G.equipment[name], cur = ent(P.equipped).map(([slot, n]) => ({ slot, n })).find(x => G.equipment[x.n]?.slot === e.slot && (e.slot !== 'guard' || G.equipment[x.n].side === e.side));
    return { next: e, current: cur ? { name: cur.n, ...G.equipment[cur.n] } : null };
  };

  // ---------- roadmap ----------
  E.roadmap = (P, A = E.allocate(P)) => A.specs.map(s => {
    const kids = [];
    for (const g of s.gates) kids.push({ t: g.text, ok: g.ok, kind: g.kind, sub: g.kind === 'chain' ? (s.chains.find(c => c.item === g.item)?.quests || []).map(q => ({ t: `${q.order}. ${q.name}`, ok: false, kind: 'quest', id: q.id })) : [], have: g.have, n: g.n });
    for (const l of s.lines) if (!E.questOnly(l.item)) kids.push({ t: l.item, ok: l.unknown ? null : l.short === 0, kind: 'item', have: l.take, n: l.need, sub: [] });
    return { t: s.title, ok: s.owned, spec: s, kids };
  });

  // ---------- vault search ----------
  const STOP = new Set('the a an of to in is are for and or on at with my i do how what where which can get from it be as should best when who does use need your you me'.split(' '));
  const toks = s => s.toLowerCase().match(/[a-z0-9']+/g)?.map(w => w.replace(/'s$/, '')).filter(w => !STOP.has(w) && w.length > 1).map(w => w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/s$/, '') : w) || [];
  E.search = (docs, query, n = 5) => {
    const q = [...new Set(toks(query))], ql = query.toLowerCase();
    if (!q.length) return [];
    if (!docs.idx) { docs.idx = docs.map(d => ({ tt: toks(d.t), secs: d.s.map(s => ({ h: toks(s[0]), b: toks(s[1]) })) })); docs.df = {}; docs.idx.forEach(d => { for (const w of new Set([...d.tt, ...d.secs.flatMap(s => s.b)])) docs.df[w] = (docs.df[w] || 0) + 1; }); }
    const idf = w => Math.log(1 + docs.length / (docs.df[w] || 0.5)), res = [];
    docs.idx.forEach((d, di) => {
      const title = docs[di].t.toLowerCase(); let ts = 0;
      for (const w of q) if (d.tt.includes(w)) ts += idf(w) * 4 / Math.sqrt(d.tt.length);
      if (title.length > 3 && ql.includes(title)) ts += 14;
      d.secs.forEach((s, si) => { let sc = ts; for (const w of q) { const tf = s.b.filter(x => x === w).length; if (tf) sc += idf(w) * tf / (tf + 1.2 + s.b.length / 220); if (s.h.includes(w)) sc += idf(w) * 1.5; } if (sc > 0) res.push({ di, si, sc }); });
    });
    const per = {};
    return res.sort((a, b) => b.sc - a.sc).filter(r => (per[r.di] = (per[r.di] || 0) + 1) <= 2).slice(0, n).map(r => ({ title: docs[r.di].t, rev: docs[r.di].r, section: docs[r.di].s[r.si][0], text: docs[r.di].s[r.si][1], score: r.sc }));
  };

  root.Beeline = E;
  if (typeof module !== 'undefined') module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
