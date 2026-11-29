// Beeline shell: state, persistence, actions. Views live in views.js.
(function (root) {
  'use strict';
  const E = root.Beeline, KEY = 'beeline.profile.v1';
  const App = root.App = { G: null, docs: [], P: null, view: 'plan', ui: { bagTab: 'materials', brush: null, sel: null, beeFilter: 'All', chat: [], open: {} }, views: {}, isExample: false };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = App.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const VIEWS = App.VIEWS = [['plan', 'Do now'], ['goals', 'Goals'], ['hive', 'Hive'], ['bag', 'Bag'], ['quests', 'Quests'], ['planters', 'Planters'], ['ask', 'Ask'], ['me', 'You']];

  // ---------- shared bits ----------
  App.wiki = src => { if (!src) return ''; const [t, r] = src; return r ? `https://bee-swarm-simulator.fandom.com/index.php?oldid=${r}` : `https://bee-swarm-simulator.fandom.com/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`; };
  App.cite = src => src ? `<a class="cite" href="${App.wiki(src)}" target="_blank" rel="noopener" title="Open the wiki revision this came from">${esc(src[0])}${src[1] ? ` <i>r${src[1]}</i>` : ''}</a>` : '';
  App.conf = c => c === 'estimate' ? '<span class="tag est" title="Ranked or inferred by Beeline. Not a wiki fact.">Beeline estimate</span>' : '<span class="tag fact" title="Read directly from the wiki revision shown">Wiki fact</span>';
  App.num = n => `<b class="n">${E.fmt(n)}</b>`;
  App.slot = (item, label, cls = '', attrs = '') => `<button class="slot ${cls}" data-a="item" data-id="${esc(item)}" title="${esc(item)}" ${attrs}>${Icon.item(item)}<span class="cnt">${label}</span></button>`;
  App.bar = (pct, text, cls = '') => `<span class="pbar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct * 100)).toFixed(1)}%"></i><em>${text}</em></span>`;
  App.ring = (pct, inner) => `<span class="ring" style="--p:${Math.round(pct * 100)}"><span>${inner}</span></span>`;

  // ---------- persistence ----------
  const store = { db: null, ref: null, busy: false, dirty: false };
  // Imported files are untrusted: keep known names and real numbers, drop the rest.
  const nums = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => E.known(v)));
  const clean = App.clean = p => {
    const G = App.G, b = E.blank(), arr = x => Array.isArray(x) ? x : [], n = v => E.known(v) ? v : undefined, st = p.style || {}, h = p.hive || {};
    const goalOk = { equip: i => G.equipment[i], bee: i => G.bees[i], item: i => G.items[i], quest: i => E.questById[i], slot: () => true };
    return { ...b, name: String(p.name || ''), source: p.source ? String(p.source) : undefined, updated: n(p.updated), beeCount: n(p.beeCount), beeTypes: n(p.beeTypes), inv: nums(p.inv), planters: nums(p.planters), done: nums(p.done), reserve: nums(p.reserve), buffs: nums(p.buffs), stats: p.stats ? nums(p.stats) : undefined,
      owned: Object.fromEntries(Object.keys(p.owned || {}).filter(k => p.owned[k] && G.equipment[k]).map(k => [k, true])), equipped: Object.fromEntries(Object.entries(p.equipped || {}).filter(([, v]) => G.equipment[v])), skipQ: Object.fromEntries(Object.keys(p.skipQ || {}).map(k => [k, true])), flags: Object.fromEntries(Object.entries(p.flags || {}).map(([k, v]) => [k, !!v])),
      hive: { slots: Math.max(25, Math.min(50, n(h.slots) || 25)), cells: arr(h.cells).slice(0, 50).map(c => c && G.bees[c.b] ? { b: c.b, l: n(c.l), g: !!c.g || undefined, m: c.m ? (G.mutations.find(m => m.id === c.m) || G.mutations.find(m => m.name === c.m) || { id: String(c.m) }).id : undefined, mv: n(c.mv), q: c.q ? String(c.q) : undefined } : null) },
      goals: arr(p.goals).filter(g => g && goalOk[g.type]?.(g.id)).map(g => ({ type: g.type, id: String(g.id), n: n(g.n), gifted: !!g.gifted || undefined })), quests: arr(p.quests).filter(q => q && E.questById[q.id]).map(q => ({ id: q.id, prog: arr(q.prog).map(v => v === true ? true : n(v)), need: q.need ? arr(q.need).map(n) : undefined })),
      style: { mode: ['macro', 'mixed', 'manual'].includes(st.mode) ? st.mode : 'mixed', color: ['Red', 'Blue', 'White'].includes(st.color) ? st.color : '', robux: !!st.robux, honeyHour: n(st.honeyHour) }, amulets: arr(p.amulets).map(a => ({ name: String(a?.name || ''), stats: String(a?.stats || '') })),
      log: arr(p.log).filter(x => x && E.known(x.t)).map(x => ({ d: String(x.d || ''), t: x.t, inv: nums(x.inv) })), sessions: arr(p.sessions).filter(x => x && [x.t, x.h, x.gain, x.rate].every(E.known)), session: p.session && E.known(p.session.t) && E.known(p.session.honey) ? { t: p.session.t, honey: p.session.honey } : undefined };
  };
  App.valid = p => !!p && typeof p === 'object' && typeof p.inv === 'object' && !Array.isArray(p.inv) && Object.values(p.inv).every(v => v == null || typeof v === 'number');
  function readLocal() { try { const t = localStorage.getItem(KEY); const p = t && JSON.parse(t); return App.valid(p) ? clean(p) : null; } catch { return null; } }
  App.save = () => {
    if (App.isExample) return;
    App.P.updated = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(App.P)); } catch { if (!App.warned) { App.warned = true; setTimeout(() => App.toast('This browser is blocking storage. Use Export on the You tab to keep your account.'), 50); } }
    store.dirty = true; clearTimeout(store.t); store.t = setTimeout(flush, 900);
  };
  async function flush() {
    if (!store.ref || store.busy || !store.dirty) return;
    store.busy = true; store.dirty = false;
    try { await store.ref.set({ profile: JSON.stringify(App.P), at: App.P.updated }); } catch (e) { console.warn('Profile sync failed', e?.code || e); }
    store.busy = false; if (store.dirty) flush();
  }
  async function connect() {
    if (!root.claude?.use) return;
    root.claude.use('sample').then(async s => { if (!s) return; App.sample = s; App.limits = await s.limits().catch(() => null); App.render(); });
    root.claude.use('downloads').then(d => { App.downloads = d; });
    try {
      const [db, user] = await Promise.all([root.claude.use('db'), root.claude.use('user')]);
      if (!db || !user) return;
      const id = await user.id(); if (!id) return;
      const ref = db.doc(`data/users/${id}/profile`), snap = await ref.get();
      let p = null;
      if (snap.exists) { try { p = JSON.parse(snap.data().profile); } catch { /* ignore a damaged copy */ } }
      if (!App.valid(p) && App.isExample) { const seed = await db.doc('seed/account').get().catch(() => null); if (seed?.exists) { try { p = JSON.parse(seed.data().profile); } catch { /* none */ } } }
      store.ref = ref;
      if (App.valid(p) && (App.isExample || (p.updated || 0) > (App.P.updated || 0))) { App.P = clean(p); App.isExample = false; App.render(); }
    } catch (e) { console.warn('No synced storage in this view', e?.code || e); }
  }

  // ---------- commit with undo ----------
  App.commit = (msg, fn, quiet) => {
    const before = JSON.stringify(App.P);
    fn(App.P);
    if (JSON.stringify(App.P) === before) return App.render();
    App.hist.push(before); if (App.hist.length > 60) App.hist.shift(); App.redo = [];
    App.snap(); App.save(); App.render();
    if (!quiet) App.toast(msg, App.undo);
  };
  App.hist = []; App.redo = [];
  const step = (from, to, msg) => { if (!from.length) return; to.push(JSON.stringify(App.P)); App.P = JSON.parse(from.pop()); if (App.ui.sel != null && !App.P.hive.cells[App.ui.sel]) App.ui.sel = null; App.save(); App.render(); App.toast(msg); };
  App.undo = () => step(App.hist, App.redo, 'Undone'); App.redoIt = () => step(App.redo, App.hist, 'Redone');
  App.snap = force => { // one log entry per day, updated in place
    const P = App.P, day = new Date().toISOString().slice(0, 10), last = P.log[P.log.length - 1], inv = { ...P.inv };
    if (!force && last && last.d === day) Object.assign(last, { t: Date.now(), inv }); else P.log.push({ d: day, t: Date.now(), inv });
    if (P.log.length > 300) P.log.splice(0, P.log.length - 300);
  };
  App.toast = (msg, undo) => { const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button id="undo">Undo</button>' : ''}`; t.hidden = false; t.classList.remove('in'); void t.offsetWidth; t.classList.add('in'); if (undo) $('#undo').onclick = () => { t.hidden = true; undo(); }; clearTimeout(App.tt); App.tt = setTimeout(() => { t.hidden = true; }, 6000); };
  App.sheet = html => { const d = $('#sheet'), h = `<button class="x" data-a="close" aria-label="Close">×</button><div class="sbody">${html}</div>`; const key = html.slice(0, 160); if (d.open && App._sk === key) morph(d, h); else { d.innerHTML = h; d.scrollTop = 0; } App._sk = key; if (!d.open) d.showModal(); };

  // ---------- DOM patching ----------
  // Re-rendering must never destroy the element a player is typing in or clicking. Nodes are patched in place,
  // and nothing is redrawn between pointer down and the click it produces.
  const keyOf = n => n.nodeType === 1 ? n.id || n.getAttribute('data-key') || '' : '';
  function patch(o, n) {
    if (o.nodeType === 3) { if (o.data !== n.data) o.data = n.data; return; }
    if (o.nodeType !== 1) return;
    if (o.namespaceURI !== 'http://www.w3.org/1999/xhtml') { if (o.outerHTML !== n.outerHTML) o.replaceWith(n.cloneNode(true)); return; }
    const focus = document.activeElement === o, changed = o.getAttribute('value') !== n.getAttribute('value');
    for (const a of [...o.attributes]) if (!n.hasAttribute(a.name) && !(a.name === 'open' && /DETAILS|DIALOG/.test(o.tagName))) o.removeAttribute(a.name);
    for (const a of n.attributes) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
    if (o.tagName === 'INPUT') { if (o.type === 'checkbox') o.checked = n.hasAttribute('checked'); else if (!focus || (changed && o.dataset.c)) { const v = n.getAttribute('value') || ''; if (o.value !== v) o.value = v; } return; }
    if (o.tagName === 'TEXTAREA') return;
    kids(o, n);
    if (o.tagName === 'SELECT' && !focus) { const s = [...o.options].find(x => x.hasAttribute('selected')); if (s) o.value = s.value; }
  }
  function kids(o, n) {
    let c = o.firstChild;
    for (const w of [...n.childNodes]) {
      const k = keyOf(w);
      if (k && c && keyOf(c) !== k) { let f = c; while (f && keyOf(f) !== k) f = f.nextSibling; if (f) { o.insertBefore(f, c); c = f; } }
      if (c && c.nodeType === w.nodeType && c.nodeName === w.nodeName && keyOf(c) === k) { const next = c.nextSibling; patch(c, w); c = next; }
      else o.insertBefore(w.cloneNode(true), c);
    }
    while (c) { const x = c.nextSibling; c.remove(); c = x; }
  }
  function morph(el, html) { const t = document.createElement(el.tagName); t.innerHTML = html; kids(el, t); }
  let hold = false, pend = false;
  addEventListener('pointerdown', () => { hold = true; }, true);
  const release = () => { hold = false; if (pend) { pend = false; App.render(); } };
  addEventListener('pointerup', () => setTimeout(release, 0), true); addEventListener('pointercancel', release, true); addEventListener('click', () => { hold = false; }, true); addEventListener('blur', release);
  App.close = () => { const d = $('#sheet'); if (d.open) d.close(); App.ui.sheet = null; };

  // ---------- game actions ----------
  App.setInv = (item, v) => { if (v === undefined) delete App.P.inv[item]; else App.P.inv[item] = Math.max(0, v); };
  App.addInv = (item, n) => { if (E.known(App.P.inv[item])) App.P.inv[item] = Math.max(0, App.P.inv[item] + n); else if (n > 0 && App.G.items[item]) App.P.inv[item] = undefined; };
  App.applyCraft = (item, n) => { const pl = E.craft(item, n, App.plan().alloc.spare); if (!pl.ok) return App.toast('Spare materials no longer cover that'); App.commit(`Blended ${n} ${E.plural(item, n)}`, () => { for (const [k, v] of Object.entries(pl.uses)) App.addInv(k, -v); App.addInv(item, n); }); };
  App.applyBuy = id => { const s = App.plan().alloc.specs.find(x => x.id === id); if (!s) return; App.commit(`${s.title} bought`, P => { if (s.kind !== 'item') for (const l of s.lines) App.addInv(l.item, -l.need); if (s.kind === 'equip') { if (s.slot === 'planter') P.planters[s.goal.id] = (P.planters[s.goal.id] || 0) + 1; else { P.owned[s.goal.id] = true; P.equipped[App.slotKey(s.goal.id)] = s.goal.id; } } if (s.kind === 'slot') P.hive.slots = s.goal.n || P.hive.slots + 1; P.goals = P.goals.filter(g => E.goalId(g) !== id); }); App.burst(); };
  App.slotKey = n => { const e = App.G.equipment[n]; return e.slot === 'guard' ? (e.side === 'right' ? 'guardR' : 'guardL') : e.slot; };
  App.turnIn = qid => {
    const q = E.questById[qid], nx = q.repeat ? null : App.G.quests.find(x => x.npc === q.npc && !x.repeat && x.order === q.order + 1 && x.group === q.group);
    App.commit(`${q.name} handed in`, P => {
      P.quests = P.quests.filter(a => a.id !== qid);
      for (const [k, v] of Object.entries(q.rewards)) if (k === 'Polar Power' || k === 'Science Enhancement') P.buffs[k] = (P.buffs[k] || 0) + 1; else App.addInv(k, v);
      if (q.repeat) { if (E.known(P.done[q.npc])) P.done[q.npc]++; } else P.done[q.npc] = Math.max(P.done[q.npc] || 0, q.order);
      if (nx && !P.quests.some(a => a.id === nx.id)) P.quests.unshift({ id: nx.id, prog: [] });
    });
    App.burst();
  };
  App.burst = () => { // a little honey splash when something finishes
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < 14; i++) { const s = document.createElement('i'); s.className = 'drop'; s.style.cssText = `left:${40 + Math.random() * 20}%;--x:${(Math.random() * 2 - 1) * 260}px;--y:${-120 - Math.random() * 220}px;--r:${Math.random() * 360}deg;animation-delay:${Math.random() * 90}ms`; document.body.append(s); setTimeout(() => s.remove(), 1400); }
  };
  App.plan = () => { const k = JSON.stringify(App.P); if (App._pk !== k) { App._pk = k; App._p = E.plan(App.P); } return App._p; };

  // ---------- render ----------
  App.render = () => {
    if (hold) { pend = true; return; }
    pend = false;
    const P = App.P;
    morph($('#hud'), `<span class="hist"><button data-a="undo" id="b-undo" ${App.hist.length ? '' : 'disabled'} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button><button data-a="redo" id="b-redo" ${App.redo.length ? '' : 'disabled'} title="Redo (Ctrl+Y)" aria-label="Redo">↷</button></span><button class="pill honey" data-a="item" data-id="Honey"><span>Honey</span><b><u class="gold">${E.known(P.inv.Honey) ? Math.round(P.inv.Honey).toLocaleString('en-US') : 'tap to set'}</u></b></button>${E.known(P.stats?.Capacity) ? `<span class="pill pollen"><span>Capacity</span><b><u>${P.stats.Capacity.toLocaleString('en-US')}</u></b></span>` : ''}`);
    morph($('#tabs'), VIEWS.map(([k, t]) => `<button role="tab" id="tab-${k}" aria-selected="${App.view === k}" class="${App.view === k ? 'on' : ''}" data-a="go" data-id="${k}">${Icon.tab[k]}<span>${t}</span></button>`).join(''));
    const m = $('#main'); if (m.dataset.view !== App.view) m.innerHTML = ''; m.dataset.view = App.view;
    morph(m, (App.isExample ? `<div class="example" id="exb"><b>Example account.</b> Try anything. Nothing here is saved. <button class="btn sm" data-a="start">Set up my account</button> <button class="btn sm ghost" data-a="import">Import a file</button></div>` : '') + App.views[App.view]());
    if (App.ui.sheet && $('#sheet').open) App.ui.sheet();
    App.after?.[App.view]?.();
  };
  App.go = (v, keep) => { if (!App.views[v]) v = 'plan'; App.view = v; if (!keep) scrollTo(0, 0); try { if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v); } catch { /* sandboxed */ } App.render(); };

  // ---------- events ----------
  const A = App.actions = {
    go: d => App.go(d.id), close: () => App.close(),
    item: d => App.openItem(d.id), gear: d => App.openGear(d.id), bee: d => App.openBee(d.id),
    craft: d => App.applyCraft(d.id, +d.n), buy: d => App.applyBuy(d.id), turnin: d => { const aq = App.P.quests.find(q => q.id === d.id), st = aq && E.questState(App.P, aq); if (st && !st.ready && !d.force) return App.sheet(`<h2>Hand in anyway?</h2><p>${st.done} of ${st.total} objectives are marked complete. Handing in adds the rewards to your bag and moves you to the next quest.</p><div class="row">${`<button class="btn green" data-a="turninYes" data-id="${esc(d.id)}">Yes, it is handed in</button>`}<button class="btn ghost" data-a="close">Not yet</button></div>`); App.turnIn(d.id); },
    turninYes: d => { App.close(); App.turnIn(d.id); }, undo: () => App.undo(), redo: () => App.redoIt(),
    undoSnooze: () => { App.ui.snooze = {}; App.render(); },
    snooze: d => { (App.ui.snooze ||= {})[d.id] = 1; App.render(); },
    flag: d => App.commit('Saved', P => { P.flags[d.id] = !P.flags[d.id]; }),
    goalAdd: d => App.commit(`${d.id} added to goals`, P => { const g = { type: d.t, id: d.id }; if (d.n) g.n = +d.n; if (d.g) g.gifted = true; if (!P.goals.some(x => E.goalId(x) === E.goalId(g))) P.goals.push(g); }),
    goalDel: d => App.commit('Goal removed', P => { P.goals = P.goals.filter(g => E.goalId(g) !== d.id); }),
    goalUp: d => App.commit('Priority changed', P => { const i = P.goals.findIndex(g => E.goalId(g) === d.id), j = i + (+d.by); if (j >= 0 && j < P.goals.length) [P.goals[i], P.goals[j]] = [P.goals[j], P.goals[i]]; }, true),
    toggle: d => { App.ui.open[d.id] = !App.ui.open[d.id]; App.render(); },
    ui: d => { App.ui[d.k] = d.v; App.render(); },
    qAdd: d => { App.commit(`${E.questById[d.id].name} added`, P => { if (!P.quests.some(q => q.id === d.id)) P.quests.unshift({ id: d.id, prog: [] }); }); App.close(); },
    qDel: d => App.commit('Quest removed', P => { P.quests = P.quests.filter(q => q.id !== d.id); }),
    qEdit: d => App.openObjective(d.id, +d.i),
    qTake: d => { const r = E.questById[d.id].reqs[+d.i]; App.commit(`Objective complete, ${d.n} ${r.item} taken from your bag`, P => { const q = P.quests.find(x => x.id === d.id); (q.prog ||= [])[+d.i] = true; App.addInv(r.item, -d.n); }); App.close(); },
    qDone: d => { App.commit('Objective complete', P => { const q = P.quests.find(x => x.id === d.id); (q.prog ||= [])[+d.i] = q.prog?.[+d.i] === true ? undefined : true; }, true); App.close(); },
    own: d => App.commit(App.P.owned[d.id] ? `${d.id} unmarked` : `${d.id} marked owned`, P => { if (P.owned[d.id]) { delete P.owned[d.id]; for (const k in P.equipped) if (P.equipped[k] === d.id) delete P.equipped[k]; } else P.owned[d.id] = true; }),
    equip: d => App.commit(`${d.id} equipped`, P => { P.owned[d.id] = true; P.equipped[App.slotKey(d.id)] = d.id; }),
    unequip: d => App.commit('Slot cleared', P => { delete P.equipped[d.id]; }),
    planter: d => App.commit('Planters updated', P => { const n = Math.max(0, (P.planters[d.id] || 0) + (+d.by)); if (n) P.planters[d.id] = n; else delete P.planters[d.id]; }, true),
    start: () => App.openSetup(), import: () => $('#file').click(), export: () => App.exportFile(), snapshot: () => { App.snap(true); App.save(); App.render(); App.toast('Snapshot saved'); },
    sessStart: () => App.commit('Session started', P => { P.session = { t: Date.now(), honey: P.inv.Honey }; }, true),
    wipe: () => App.sheet(`<h2>Clear this account?</h2><p>This removes everything you entered in this browser. Export first if you want a copy.</p><div class="row"><button class="btn" data-a="export">Export a copy</button><button class="btn red" data-a="wipeYes">Clear it</button></div>`),
    wipeYes: () => { App.P = E.blank(); App.isExample = false; App.save(); App.close(); App.go('me'); },
    snapPick: () => $('#shots').click(), paste: () => App.openPaste(),
  };
  document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; const fn = A[el.dataset.a]; if (fn) { e.preventDefault(); fn(el.dataset, el, e); } });
  document.addEventListener('change', e => { const el = e.target, k = el.dataset?.c; if (k && App.changes[k]) App.changes[k](el.dataset, el); });
  document.addEventListener('input', e => { const el = e.target, k = el.dataset?.i; if (k && App.inputs[k]) App.inputs[k](el.dataset, el); });
  document.addEventListener('submit', e => { e.preventDefault(); const k = e.target.dataset.s; if (k && App.submits[k]) App.submits[k](e.target); });
  App.changes = {
    inv: (d, el) => { const v = E.parseNum(el.value); if (el.value.trim() && v === undefined) { el.setAttribute('aria-invalid', 'true'); return App.toast('Use a number like 250, 1.2M or 116B'); } App.commit(`${d.id} set`, () => App.setInv(d.id, v), true); },
    reserve: (d, el) => App.commit('Reserve set', P => { const v = E.parseNum(el.value); if (v) P.reserve[d.id] = v; else delete P.reserve[d.id]; }, true),
    prog: (d, el) => App.commit('Progress saved', P => { const q = P.quests.find(x => x.id === d.id), v = E.parseNum(el.value); (q.prog ||= [])[+d.n] = v; }, true),
    need: (d, el) => App.commit('Target saved', P => { const q = P.quests.find(x => x.id === d.id); (q.need ||= [])[+d.n] = E.parseNum(el.value); }, true),
    done: (d, el) => App.commit('Saved', P => { const v = E.parseNum(el.value); if (v === undefined) delete P.done[d.id]; else P.done[d.id] = v; }, true),
    style: (d, el) => App.commit('Saved', P => { P.style[d.id] = el.type === 'checkbox' ? el.checked : d.num ? E.parseNum(el.value) : el.value; }, true),
    prof: (d, el) => App.commit('Saved', P => { P[d.id] = d.num ? E.parseNum(el.value) : el.value; }, true),
    stat: (d, el) => App.commit('Saved', P => { P.stats ||= {}; P.stats[d.id] = E.parseNum(el.value.replace('%', '')); }, true),
    buff: (d, el) => App.commit('Saved', P => { P.buffs[d.id] = E.parseNum(el.value); }, true),
    slots: (d, el) => App.commit('Saved', P => { P.hive.slots = Math.max(25, Math.min(50, E.parseNum(el.value) || 25)); }, true),
    amu: (d, el) => App.commit('Saved', P => { (P.amulets[+d.id] ||= { name: '', stats: '' })[d.k] = el.value; P.amulets = P.amulets.filter(a => a.name || a.stats); }, true),
    cell: (d, el) => App.commit('Bee updated', P => { const c = P.hive.cells[+d.id]; c[d.k] = d.num ? E.parseNum(el.value) : el.type === 'checkbox' ? el.checked : el.value; }, true),
    goalN: (d, el) => App.commit('Goal updated', P => { const g = P.goals.find(x => E.goalId(x) === d.id); g.n = E.parseNum(el.value) || 1; }, true),
  };
  App.inputs = { find: (d, el) => { App.ui[d.k] = el.value; App.render(); } };
  App.submits = {};
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('#main input.inv')) { e.preventDefault(); const l = [...document.querySelectorAll('#main input.inv')], n = l[l.indexOf(e.target) + 1]; e.target.blur(); if (n) { n.focus(); n.select(); } } const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox'; if (e.key === 'Escape' && (App.ui.tool || App.ui.sel != null)) { App.ui.tool = null; App.ui.sel = null; App.render(); } if ((e.ctrlKey || e.metaKey) && !typing && /^[zy]$/i.test(e.key)) { e.preventDefault(); e.key.toLowerCase() === 'y' || e.shiftKey ? App.redoIt() : App.undo(); } });

  // ---------- files ----------
  App.exportFile = async () => {
    const data = JSON.stringify(App.P, null, 1), filename = 'beeline-account.json';
    if (App.downloads) { try { await App.downloads.save({ filename, data }); App.toast('Saved'); } catch (e) { if (e?.code !== 'declined') App.toast('Could not save the file here'); } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  App.importText = t => { let p; try { p = JSON.parse(t); } catch { return App.toast('That file is not JSON'); } if (!App.valid(p)) return App.toast('That file is not a Beeline account'); App.isExample = false; App.commit('Account imported', () => { App.P = clean(p); }); App.close(); };

  // ---------- boot ----------
  App.boot = async () => {
    const inline = id => { const el = document.getElementById(id); return el ? JSON.parse(el.textContent) : null; };
    const load = async (id, f) => inline(id) || (await fetch(f)).json();
    const [G, docs, ex] = await Promise.all([load('d-game', 'game.json'), load('d-corpus', 'corpus.json'), load('d-example', 'example.json')]);
    try { Icon.IMG = inline('d-img') || (root.claude ? await (await fetch('images.json')).json() : {}); } catch { Icon.IMG = {}; }
    Icon.scan().then(() => { if (App.P) App.render(); });
    App.G = G; App.docs = docs; E.init(G);
    App.P = readLocal();
    if (!App.P) { const mine = inline('d-account'); if (mine) { App.P = clean(mine); App.save(); } else { App.P = clean(ex); App.isExample = true; } }
    const v = location.hash.slice(1); if (App.views[v]) App.view = v;
    addEventListener('hashchange', () => { const h = location.hash.slice(1); if (App.views[h] && h !== App.view) App.go(h); });
    addEventListener('storage', e => { if (e.key === KEY && !App.isExample) { const p = readLocal(); if (p && (p.updated || 0) > (App.P.updated || 0)) { App.P = p; App.hist = []; App.render(); App.toast('Updated from another tab'); } } });
    $('#file').onchange = async e => { const f = e.target.files[0]; if (f) App.importText(await f.text()); e.target.value = ''; };
    $('#shots').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) App.readShots(f); };
    $('#sheet').addEventListener('close', () => { App.ui.sheet = null; if (App.view === 'hive' && innerWidth <= 720 && App.ui.sel != null) { App.ui.sel = null; App.ui.change = false; App.render(); } });
    $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') App.close(); });
    App.render(); connect();
  };
})(globalThis);
