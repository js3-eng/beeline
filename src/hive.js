// Hive editor. Tap a bee to edit it, tap an empty slot or a bee in the list to add one.
// Quick tools (Gift, Mutate, Level, Remove) apply to every bee you tap or drag across until you press Done.
(function (root) {
  'use strict';
  const App = root.App, E = root.Beeline, V = App.views, { esc, cite, conf, num, hd, box, btn } = App, ent = Object.entries, keys = Object.keys;
  const RC = { Common: '#b0763c', Rare: '#dfe3e6', Epic: '#f3d64a', Legendary: '#58d8ee', Mythic: '#c29bff', Event: '#8fe07a' }, RORD = keys(RC);
  const MAXL = 25, slotsOf = P => Math.max(25, P.hive.slots || 25), small = () => innerWidth <= 720;
  const mut = id => App.G.mutations.find(m => m.id === id), mutLabel = m => `${m.name} ${m.op === 'Mul' || m.step < 1 ? '%' : '+'}`;
  const hx = (b, cls = '') => `<span class="hx ${cls}" style="--rc:${RC[App.G.bees[b].rarity]}">${Icon.face(b, App.G.bees[b].skin)}</span>`;
  const mutChips = (cur, action) => `<div class="muts" role="group" aria-label="Mutation"><button class="mchip ${!cur ? 'on' : ''}" data-a="${action}" data-id="">None</button>${App.G.mutations.map(m => `<button class="mchip ${cur === m.id ? 'on' : ''}" aria-pressed="${cur === m.id}" data-a="${action}" data-id="${m.id}"><i style="background:${m.color}"></i>${esc(mutLabel(m))}</button>`).join('')}</div>`;

  function editor(P, i) {
    const c = P.hive.cells[i], b = App.G.bees[c.b], m = mut(c.m), max = m && E.mutMax(c.m, c.l || MAXL), show = m && E.known(c.mv) ? (m.op === 'Mul' ? Math.round((c.mv - 1) * 100) : m.step < 1 ? Math.round(c.mv * 100) : c.mv) : '', mx = m && (m.op === 'Mul' ? Math.round((max - 1) * 100) : m.step < 1 ? Math.round(max * 100) : max);
    const first = c.g && P.hive.cells.filter(x => x?.g && x.b === c.b).length > 1;
    return `<div class="insp"><div class="ihead">${hx(c.b, 'lg')}<div><h3>${c.g ? '★ Gifted ' : ''}${esc(c.b)}</h3><small>${esc(b.rarity)}, ${esc(b.color)}. Slot ${i + 1}</small></div></div>
      <button class="giftbtn ${c.g ? 'on' : ''}" data-a="hGift" aria-pressed="${!!c.g}"><b>★</b><span>${c.g ? 'Gifted' : 'Not gifted. Tap to gift'}<small>Hive bonus: ${esc(b.bonus)}${first ? ' (already active from another one)' : ''}</small></span></button>
      <div class="irow"><span>Level</span><span class="step"><button data-a="hLv" data-by="-1" aria-label="Level down">−</button><input id="clv" data-c="hLevel" inputmode="numeric" value="${c.l ?? ''}" placeholder="?" aria-label="Level, 1 to 25"><button data-a="hLv" data-by="1" aria-label="Level up">+</button></span></div>
      <h4>Mutation</h4>${mutChips(c.m, 'hMut')}${m ? `<label class="irow"><span>How much${mx ? ` <small>up to ${mx}${m.op === 'Mul' || m.step < 1 ? '%' : ''} at level ${c.l || MAXL}</small>` : ''}</span><input id="cmv" data-c="hMutVal" inputmode="decimal" value="${show}" placeholder="?"></label>` : ''}
      <label class="irow"><span>Beequips</span><input id="cbq" data-c="hBq" value="${esc(c.q || '')}" placeholder="none" list="bq-list"></label>
      <div class="row">${btn('Add another like this', 'hDup', {}, 'sm')}${btn('Change bee', 'hChange', {}, 'sm')}${btn('About', 'bee', { id: c.b }, 'sm ghost')}${btn('Remove', 'hDel', {}, 'sm red')}${btn('Done', 'hDone', {}, 'sm ghost')}</div></div>`;
  }
  function palette(P) {
    const G = App.G, f = App.ui.beeFilter, q = (App.ui.bq || '').toLowerCase(), h = {};
    for (const c of P.hive.cells) if (c) h[c.b] = (h[c.b] || 0) + 1;
    const bees = keys(G.bees).filter(b => (f === 'All' || G.bees[b].color === f || G.bees[b].rarity === f) && b.toLowerCase().includes(q)).sort((a, b) => RORD.indexOf(G.bees[a].rarity) - RORD.indexOf(G.bees[b].rarity) || a.localeCompare(b));
    return `<div class="addopts"><button class="opt ${App.ui.addG ? 'on' : ''}" data-a="hAddG" aria-pressed="${!!App.ui.addG}">★ Add as gifted</button><label class="inl">Level <input id="addl" data-c="hAddL" inputmode="numeric" value="${App.ui.addL || ''}" placeholder="?"></label></div>
      <input id="bq" class="find" type="search" placeholder="Search bees" data-i="find" data-k="bq" value="${esc(App.ui.bq || '')}" aria-label="Search bees"><div class="seg wide wrap">${['All', 'Red', 'Blue', 'Colorless', 'Mythic', 'Event'].map(x => `<button data-a="ui" data-k="beeFilter" data-v="${x}" class="${f === x ? 'on' : ''}">${x}</button>`).join('')}</div>
      <div class="palette">${bees.map(b => `<button class="beebtn" data-key="pb-${esc(b)}" data-a="hAdd" data-id="${esc(b)}" title="Add ${esc(b)}">${hx(b)}<small>${esc(b.replace(' Bee', ''))}</small>${h[b] ? `<i>x${h[b]}</i>` : ''}</button>`).join('') || '<p class="mut">No bee by that name.</p>'}</div>`;
  }
  const TOOLS = [['gift', '★', 'Gift'], ['mut', '◉', 'Mutate'], ['lvl', '#', 'Set level'], ['del', '×', 'Remove']];
  function toolPanel(P) {
    const t = App.ui.tool;
    const body = { gift: '<p>Tap or drag across every gifted bee in your hive. Tap one again to take it back.</p>', mut: `<p>Pick a mutation, then tap the bees that have it. The color matches the level number in game.</p>${mutChips(App.ui.toolMut, 'hToolMut')}`, lvl: `<p>Choose a level, then tap the bees that are that level.</p><div class="irow"><span>Level</span><span class="step"><button data-a="hToolLv" data-by="-1" aria-label="Level down">−</button><input id="tlv" data-c="hToolLevel" inputmode="numeric" value="${App.ui.toolLv || 10}"><button data-a="hToolLv" data-by="1" aria-label="Level up">+</button></span></div><div class="row">${btn('Use on every bee', 'hAllLv', {}, 'sm')}</div>`, del: '<p>Tap bees to take them out. Undo is at the top of the page.</p>' }[t];
    return `${body}<div class="row">${btn('Done', 'hDone', {}, 'green')}</div>`;
  }
  const BQ = ['Thumbtack', 'Bottle Cap', 'Kazoo', 'Sweatband', 'Camo Bandana', 'Bandage', 'Thimble', 'Whistle', 'Charm Bracelet', 'Paperclip', 'Beret', 'Bang Snap', 'Bead Lizard', 'Pink Shades', 'Lei', 'Smiley Sticker', 'Demon Talisman', 'Camphor Lip Balm', 'Autumn Sunhat', 'Rose Headband', 'Pink Eraser', 'Candy Ring'];

  V.hive = () => {
    const P = App.P, G = App.G, h = E.hive(P), slots = slotsOf(P), sel = App.ui.sel, c = sel != null && P.hive.cells[sel], t = App.ui.tool, tot = E.beeCount(P);
    let cells = '';
    for (let i = 0; i < 50; i++) {
      const x = P.hive.cells[i], locked = i >= slots && !x, b = x && G.bees[x.b], m = x && mut(x.m);
      cells += `<button class="cell${locked ? ' lock' : ''}${x?.g ? ' gift' : ''}${sel === i ? ' sel' : ''}" id="cell${i}" data-cell="${i}" style="${b ? `--rc:${RC[b.rarity]}` : ''}" aria-label="Slot ${i + 1}: ${locked ? 'locked' : x ? `${esc(x.b)}${x.l ? ', level ' + x.l : ''}${x.g ? ', gifted' : ''}${m ? ', mutated ' + esc(m.name) : ''}` : 'empty'}" ${locked ? 'disabled' : ''}><span class="hexo"><span class="hexi">${b ? Icon.face(x.b, b.skin) : locked ? '' : '<i class="plus">+</i>'}</span></span>${x && (x.l || m) ? `<em ${m ? `style="color:${m.color}"` : ''}>${x.l || '?'}</em>` : ''}${x?.g ? '<u>★</u>' : ''}</button>`;
    }
    const last = App.ui.lastAdd, lc = last != null && P.hive.cells[last];
    const panel = t ? box({ gift: 'Gifting', mut: 'Mutations', lvl: 'Levels', del: 'Removing' }[t], toolPanel(P), 'toolbox') : c && !App.ui.change ? box('Your bee', editor(P, sel)) : box(sel != null ? `Pick a bee for slot ${sel + 1}` : 'Add a bee', `${lc && sel == null ? `<div class="lastadd">${hx(lc.b)}<span>Added ${esc(lc.b)} to slot ${last + 1}.</span>${btn(lc.g ? 'Gifted ★' : 'Gift it', 'hLastGift', {}, 'sm')}${btn('Edit', 'hLastEdit', {}, 'sm ghost')}</div>` : `<p class="mut">${sel != null ? 'Tap a bee below to put it here.' : 'Tap a bee and it goes into the next empty slot. Tap any bee in your hive to gift, mutate or level it.'}</p>`}${palette(P)}`);
    return hd('Hive', `${h.n} of ${tot || '?'} bees added. ${h.gifted} gifted. ${h.mutated || 0} mutated.${h.avg ? ` Average level ${h.avg.toFixed(1)}.` : ''}`, `<div class="row"><label class="inl">Slots bought <input data-c="slots" id="hslots" inputmode="numeric" value="${slots}"></label><label class="inl">Total bees <input data-c="beeN" id="hbees" inputmode="numeric" value="${P.beeCount ?? ''}" placeholder="${h.n || '?'}"></label></div>`) +
      `<div class="hivecols"><div><div class="tools" role="toolbar" aria-label="Quick tools"><span>Quick tools</span>${TOOLS.map(([k, g, n]) => `<button class="tool ${t === k ? 'on' : ''}" aria-pressed="${t === k}" data-a="hTool" data-id="${k}"><b>${g}</b>${n}</button>`).join('')}</div><div class="comb ${t ? 'mode-' + t : ''}" id="comb">${cells}</div></div><div class="hpanel">${small() && sel != null ? '' : panel}</div><aside class="side">${side(P, h)}</aside></div><datalist id="bq-list">${BQ.map(x => `<option value="${x}">`).join('')}</datalist>`;
  };
  function side(P, h) {
    const sl = E.nextSlot(P), tot = h.n || 1;
    return box('Hive advice', `${h.n && !h.partial ? `<div class="cmix" role="img" aria-label="Red ${h.color.Red}, blue ${h.color.Blue}, colorless ${h.color.Colorless}">${[['Red', '#e2574c'], ['Blue', '#4a83e0'], ['Colorless', '#f4f1e6']].map(([k, c]) => h.color[k] ? `<i style="flex:${h.color[k]};background:${c}"><b>${h.color[k]}</b></i>` : '').join('')}</div>` : ''}<ul class="plain tips">${h.tips.map(t => `<li><b>${esc(t.t)}</b><p>${esc(t.why)}</p><div class="meta">${t.kind === 'info' ? '' : conf(t.kind === 'fact' ? 'verified' : 'estimate')}${cite(t.src)}</div></li>`).join('') || '<li class="mut">Add a few bees and advice shows up here.</li>'}</ul>`) +
      (h.bonuses.length ? box(`Gifted bonuses on (${h.bonuses.length})`, `<ul class="plain bon">${h.bonuses.map(b => `<li><span class="hx">${Icon.face(b.bee, App.G.bees[b.bee].skin)}</span><span><b>${esc(b.bee)}</b><br>${esc(b.bonus)}</span></li>`).join('')}</ul>`) : '') +
      (sl ? box('Next hive slot', `<p>Slot ${sl.n} costs ${num(sl.cost)} Honey. ${cite(['Hive Slot', 0])}</p>${P.goals.some(g => g.type === 'slot') ? '<p class="mut">Already one of your goals.</p>' : btn('Make it a goal', 'goalAdd', { t: 'slot', id: 'Hive slot', n: sl.n }, 'sm')}`) : '');
  }
  const cur = P => P.hive.cells[App.ui.sel], lvl = v => v === undefined ? undefined : Math.max(1, Math.min(MAXL, Math.round(v)));
  const open = () => { if (small() && App.ui.sel != null) { App.ui.sheet = () => { const P = App.P, i = App.ui.sel; if (i == null) return App.close(); App.sheet(P.hive.cells[i] && !App.ui.change ? editor(P, i) : `<h2>Pick a bee for slot ${i + 1}</h2>${palette(P)}`); }; App.ui.sheet(); } };
  const A = App.actions;
  Object.assign(A, {
    hTool: d => { App.ui.tool = App.ui.tool === d.id ? null : d.id; App.ui.sel = null; App.ui.change = false; App.render(); },
    hDone: () => { App.ui.tool = null; App.ui.sel = null; App.ui.change = false; App.close(); App.render(); },
    hGift: () => App.commit('', P => { const c = cur(P); c.g = !c.g || undefined; }, true),
    hLv: d => App.commit('', P => { const c = cur(P); c.l = lvl((c.l || 0) + (+d.by)); }, true),
    hMut: d => App.commit('', P => { const c = cur(P); c.m = d.id || undefined; c.mv = undefined; }, true),
    hDel: () => { const i = App.ui.sel; App.ui.sel = null; App.commit('Bee removed', P => { P.hive.cells[i] = null; }); App.close(); },
    hDup: () => { const c = { ...cur(App.P) }; place(c, true); },
    hChange: () => { App.ui.change = true; App.render(); },
    hAddG: () => { App.ui.addG = !App.ui.addG; App.render(); },
    hAdd: d => place({ b: d.id, g: App.ui.addG || undefined, l: App.ui.addL || undefined }),
    hLastGift: () => App.commit('', P => { const c = P.hive.cells[App.ui.lastAdd]; c.g = !c.g || undefined; }, true),
    hLastEdit: () => { App.ui.sel = App.ui.lastAdd; App.render(); open(); },
    hToolMut: d => { App.ui.toolMut = d.id; App.render(); },
    hToolLv: d => { App.ui.toolLv = lvl((App.ui.toolLv || 10) + (+d.by)); App.render(); },
    hAllLv: () => App.commit(`Every bee set to level ${App.ui.toolLv || 10}`, P => { for (const c of P.hive.cells) if (c) c.l = App.ui.toolLv || 10; }),
  });
  function place(c, next) {
    const P = App.P, n = slotsOf(P);
    let i = !next && App.ui.sel != null ? App.ui.sel : -1;
    if (i < 0) { for (let k = 0; k < n; k++) if (!P.hive.cells[k]) { i = k; break; } if (i < 0) return App.toast(`All ${n} slots are full. Tap a bee to change it, or raise Slots bought.`); }
    const old = P.hive.cells[i];
    App.commit(old ? `${old.b} changed to ${c.b}` : `${c.b} added`, Q => { Q.hive.cells[i] = { ...c, l: c.l ?? old?.l }; }, !old);
    App.ui.lastAdd = i; App.ui.change = false; if (!next && App.ui.sel != null && !old) App.ui.sel = null;
    if (small()) App.close(); App.render();
  }
  Object.assign(App.changes, {
    hLevel: (d, el) => App.commit('', P => { cur(P).l = lvl(E.parseNum(el.value)); }, true),
    hMutVal: (d, el) => { const c = cur(App.P), m = mut(c.m), x = parseFloat(el.value); let v = isNaN(x) ? undefined : m.op === 'Mul' ? 1 + x / 100 : m.step < 1 ? x / 100 : x; const max = E.mutMax(c.m, c.l || MAXL); if (v !== undefined && (v > max + 1e-9 || v < m.min - 1e-9)) { App.toast(`${mutLabel(m)} at level ${c.l || MAXL} goes from ${E.mutText(m.id, m.min)} to ${E.mutText(m.id, max)}`); v = Math.max(m.min, Math.min(max, v)); } App.commit('', P => { cur(P).mv = v; }, true); },
    hBq: (d, el) => App.commit('', P => { cur(P).q = el.value || undefined; }, true),
    hAddL: (d, el) => { App.ui.addL = lvl(E.parseNum(el.value)); App.render(); },
    hToolLevel: (d, el) => { App.ui.toolLv = lvl(E.parseNum(el.value)) || 10; App.render(); },
    beeN: (d, el) => App.commit('', P => { const v = E.parseNum(el.value); P.beeCount = v === undefined ? undefined : Math.max(E.placed(P), Math.min(50, v)); if (P.beeCount > slotsOf(P)) P.hive.slots = P.beeCount; }, true),
    slots: (d, el) => App.commit('', P => { let hi = 0; P.hive.cells.forEach((c, i) => { if (c) hi = i + 1; }); const v = E.parseNum(el.value); if (v !== undefined && v < hi) App.toast(`You have a bee in slot ${hi}, so slots cannot go below that`); P.hive.slots = Math.max(25, hi, Math.min(50, v || 25)); }, true),
  });
  const use = (P, i, to) => { const c = P.hive.cells[i], t = App.ui.tool; if (!c) return; if (t === 'gift') c.g = (to ?? !c.g) || undefined; else if (t === 'mut') { c.m = App.ui.toolMut || undefined; c.mv = undefined; } else if (t === 'lvl') c.l = App.ui.toolLv || 10; else if (t === 'del') P.hive.cells[i] = null; };
  App.after.hive = () => {
    const comb = document.getElementById('comb'); if (!comb || comb._wired) return; comb._wired = true;
    let on = false, hit = {}, last = null, first = null;
    const at = (x, y) => { const el = document.elementFromPoint(x, y)?.closest?.('[data-cell]'); return el && !el.disabled && comb.contains(el) ? +el.dataset.cell : null; };
    const trail = e => { const n = last ? Math.max(1, Math.ceil(Math.hypot(e.clientX - last[0], e.clientY - last[1]) / 18)) : 1; for (let k = 1; k <= n; k++) { const i = last ? at(last[0] + (e.clientX - last[0]) * k / n, last[1] + (e.clientY - last[1]) * k / n) : at(e.clientX, e.clientY); if (i != null && App.P.hive.cells[i] && !hit[i]) { first ??= i; hit[i] = 1; document.getElementById('cell' + i).classList.add('touched'); } } last = [e.clientX, e.clientY]; };
    comb.addEventListener('pointerdown', e => { if (!App.ui.tool) return; on = true; hit = {}; last = null; first = null; trail(e); });
    comb.addEventListener('pointermove', e => { if (on) trail(e); });
    const end = () => { if (!on) return; on = false; const ids = keys(hit); if (ids.length) App.commit(`${ids.length} bee${ids.length > 1 ? 's' : ''} updated`, P => { const to = App.ui.tool === 'gift' ? !P.hive.cells[first]?.g : undefined; ids.forEach(i => use(P, +i, to)); }, ids.length < 2); };
    comb.addEventListener('pointerup', end); comb.addEventListener('pointerleave', end); comb.addEventListener('pointercancel', end);
    comb.addEventListener('click', e => { const el = e.target.closest('[data-cell]'); if (!el || el.disabled) return; const i = +el.dataset.cell; if (App.ui.tool) { if (e.detail === 0) App.commit('', P => use(P, i), true); return; } App.ui.change = false; App.ui.sel = App.ui.sel === i ? null : i; App.ui.lastAdd = null; App.render(); open(); });
  };
})(globalThis);
