// "Do now": one clear move at a time, in plain steps. Everything else waits behind it.
(function (root) {
  'use strict';
  const App = root.App, E = root.Beeline, V = App.views, { esc, cite, conf, slot, hd, box, btn, invInput, actIcon, gring, weakText, N } = App, ent = Object.entries, keys = Object.keys;
  const left = o => E.known(o.left) ? `${E.fmt(o.left)} left` : 'progress not entered';
  // Literal steps for each kind of action.
  const steps = a => {
    const P = App.P, where = { turnin: () => [`Go to ${E.questById[a.quest].npc}.`, 'Talk to them and hand it in.', 'Press the green button. Beeline adds the rewards and loads the next quest.'],
      craft: () => ["Go to the Blender in the Badge Bearer's Guild.", `Pick ${a.item} and set it to ${N(a.n)}.`, `It uses ${ent(a.plan.uses).map(([k, v]) => `${N(v)} ${E.plural(k, v)}`).join(', ')}, all spare.`, 'Press the green button when you collect it.'],
      buy: () => { const s = App.plan().alloc.specs.find(x => x.id === a.goal); return [s?.where ? `Go to ${s.where}.` : 'Go to the shop.', `Buy ${s?.title}.`, 'Press the green button. Beeline takes the cost out of your bag.']; },
      field: () => { const f = App.plan().fields.find(x => x.field === a.field); return [`Go to ${a.field} and farm there${P.style.mode === 'macro' ? ' (good macro spot, no timing needed)' : ''}.`, `It moves: ${f.hits.slice(0, 3).map(h => `${h.label} (${left(h.o)})`).join('; ')}.`, 'Update the numbers on the Quests tab when you stop.']; },
      planter: () => [...a.planters.map(x => `Plant ${x.pn} in ${x.f}.`), 'Harvest when fully grown, then come back for the next set.'],
      chain: () => { const q = a.chain.quests[0], aq = P.quests.find(x => x.id === q.id), ob = aq ? E.objectives({ ...P, quests: [aq] }).filter(o => !o.done) : null; return [aq ? `You are on ${q.name}.` : `Take ${q.name} from ${q.npc}.`, ob?.length ? `Still to do: ${ob.slice(0, 3).map(o => `${E.reqText(o.r, o.need)} (${left(o)})`).join('; ')}.` : 'Finish its objectives.', `${a.chain.quests.length - 1} more after it until ${a.chain.item}.`]; },
      gate: () => ['Keep one of these quests running all the time.', 'Hand it in and take the next one right away.'],
      near: () => ['Finish this one while you are close.', 'Mark it on the Quests tab.'],
      reorder: () => ['Nothing to do in game.', 'Press the green button to move it up. Your far goal keeps whatever is left.'],
      luck: () => ['Go to the Wind Shrine past the 35 bee gate.', 'Donate 1 Cloud Vial. You can donate once per hour.', 'Repeat. Each vial is another chance.'],
      honey: () => ['Keep farming your best field and converting.', 'Do not buy anything off your goals list.'],
      amulet: () => ['Go to the Star Hall.', `Roll the amulet. Keep it only if it beats yours.`],
      bee: () => App.plan().goals.find(s => s.id === a.goal)?.how.map(h => h.t) || [] };
    return (where[a.kind] || (() => [a.why]))().filter(Boolean);
  };
  const doBtn = a => a.kind === 'reorder' ? btn('Move it up', 'goalTop', { id: a.goal, above: a.above }, 'green big') : a.kind === 'turnin' ? btn('Handed in', 'turnin', { id: a.quest }, 'green big') : a.kind === 'craft' ? btn('I blended these', 'craft', { id: a.item, n: a.n }, 'green big') : a.kind === 'buy' ? a.item ? btn('Got it, clear this goal', 'goalDel', { id: a.goal }, 'green big') : btn('I bought it', 'buy', { id: a.goal }, 'green big') : a.kind === 'material' ? btn('Show me how to get it', 'item', { id: a.item }, 'green big') : a.kind === 'planter' ? btn('See planter spots', 'go', { id: 'planters' }, 'green big') : a.kind === 'chain' ? btn('See the questline', 'go', { id: 'goals' }, 'green big') : a.kind === 'luck' ? btn('Set my Cloud Vials', 'item', { id: 'Cloud Vial' }, 'green big') : a.kind === 'bee' ? btn('I got it', 'beeGot', { id: a.bee, g: App.plan().goals.find(s => s.id === a.goal)?.gifted ? 1 : '' }, 'green big') : a.kind === 'amulet' ? btn('Update my amulet', 'goAmulet', {}, 'green big') : btn('Update my quests', 'go', { id: 'quests' }, 'green big');
  App.actions.goalTop = d => App.commit('Moved up', P => { const g = P.goals, i = g.findIndex(x => E.goalId(x) === d.id), j = g.findIndex(x => E.goalId(x) === d.above); if (i > j && j >= 0) g.splice(j, 0, g.splice(i, 1)[0]); });
  App.actions.needDone = () => { App.ui.needOpen = false; App.ui.needSkip = true; App.render(); };
  App.actions.goAmulet = () => { App.ui.bagTab = 'stats'; App.go('bag'); };
  const key = a => a.kind + a.title;

  V.plan = () => {
    const P = App.P, p = App.plan(), st = E.stage(P), sn = App.ui.snooze || {}, acts = p.acts.filter(a => !sn[key(a)]), now = acts[0], rest = acts.slice(1), all = App.ui.open.allacts;
    const where = st.known ? `${st.bees} bees. ${st.next ? `Next gate at ${st.next.bees}.` : 'Every bee gate is open.'}` : 'Tell Beeline your bee count to start.';
    const ng = p.goals.find(g => g.lines.some(l => l.unknown)), need = ng ? ng.lines.filter(l => l.unknown && l.item !== 'Spirit Petal').map(l => l.item) : [], needFor = ng?.title;
    const main = !p.goals.length && !P.quests.length ? `<div class="empty">${Icon.shape('flower')}<h3>Pick something to work toward</h3><p>Choose a goal and Beeline will tell you what to do, one step at a time.</p><div class="row cen">${btn('Pick a goal', 'go', { id: 'goals' }, 'green big')}${btn('Walk me through setup', 'start', {}, '')}</div></div>` :
      need.length && !App.ui.needSkip && (!now || App.ui.needOpen) && (App.ui.needOpen = true) ? `<article class="now" data-key="need"><div class="nowtop"><span class="nowic">${Icon.shape('bag', '#d8a24a')}</span><div><small>Your next move</small><h2>Show Beeline what you have</h2></div></div><p>Open your inventory in game and copy these numbers for ${esc(needFor)}. Leave any you cannot find.</p><div class="needgrid">${need.map((i, k) => `<label data-key="nd-${esc(i)}">${Icon.item(i)}<span>${esc(E.plural(i, 2))}</span>${invInput(i, 'nd' + k)}</label>`).join('')}</div><div class="row">${btn('Done', 'needDone', {}, 'green big')}</div></article>` :
      now ? `<article class="now" data-key="now"><div class="nowtop"><span class="nowic">${actIcon(now)}</span><div><small>Your next move</small><h2>${esc(now.title)}</h2></div></div><ol class="steps">${steps(now).map(s => `<li>${esc(s)}</li>`).join('')}</ol><div class="row">${doBtn(now)}${btn('Not now, next', 'snooze', { id: key(now) }, 'ghost')}</div><details class="why"><summary>Why this one?</summary><p>${esc(now.why)}</p><div class="meta">${conf(now.conf)}${cite(now.src)}${now.serves.slice(0, 4).map(s => `<span class="tag">for ${esc(s)}</span>`).join('')}</div></details></article>` : `<div class="empty">${Icon.shape('flower')}<h3>That is everything for now</h3><p>${keys(sn).length ? 'You skipped the rest.' : 'Add the quests from your quest log and Beeline can find the best field for them.'}</p>${keys(sn).length ? btn('Bring back skipped steps', 'undoSnooze', {}, 'green') : btn('Add my quests', 'go', { id: 'quests' }, 'green big')}</div>`;
    const row = a => `<li data-key="${esc(key(a))}"><button class="nrow" data-a="toggle" data-id="a:${esc(key(a))}" aria-expanded="${!!App.ui.open['a:' + key(a)]}"><span class="aico">${actIcon(a)}</span><span><b>${esc(a.title)}</b>${a.serves.length ? `<small>for ${esc(a.serves.slice(0, 2).join(', '))}</small>` : ''}</span><i>${App.ui.open['a:' + key(a)] ? '▴' : '▾'}</i></button>${App.ui.open['a:' + key(a)] ? `<div class="nbody"><ol class="steps">${steps(a).map(s => `<li>${esc(s)}</li>`).join('')}</ol><p class="mut">${esc(a.why)}</p><div class="row">${doBtn(a).replace(' big', '')}<button class="btn sm ghost" data-a="snooze" data-id="${esc(key(a))}">Skip</button>${conf(a.conf)}${cite(a.src)}</div></div>` : ''}</li>`;
    const list = rest.length ? box('After that', `<ol class="plain nlist">${rest.slice(0, all ? 40 : 4).map(row).join('')}</ol>${rest.length > 4 ? `<button class="lnk" data-a="toggle" data-id="allacts">${all ? 'Show fewer' : `Show ${rest.length - 4} more`}</button>` : ''}${keys(sn).length ? ` <button class="lnk" data-a="undoSnooze">Bring back ${keys(sn).length} skipped</button>` : ''}`) : '';
    const fs = p.fields.filter(f => f.hits.length).slice(0, all ? 6 : 2);
    const fields = fs.length ? box('Best fields for you', `<p class="mut">Ranked by how many of your open objectives move at once, then by your strongest pollen color and bees that like it. Quests your goals need (★) count double. ${conf('estimate')}</p><div class="fgrid">${fs.map(App.fieldCard).join('')}</div>`) : '';
    const ask = p.ask.filter(q => !P.skipQ?.[q.t]), q = ask[0], total = p.ask.length;
    const qbox = q ? box('Quick question', `<div class="oneq" data-key="${esc(q.t)}">${q.item ? Icon.item(q.item) : '<span class="qm">?</span>'}<b>${esc(q.t)}</b><small>${esc(q.why)}</small><div class="row cen">${q.item ? invInput(q.item, 'oneq', 'lg') : q.flag ? btn('Yes', 'flag', { id: q.flag }, 'green') : btn('Answer', 'go', { id: q.view || 'me' }, 'green')}${btn("I don't know", 'skipQ', { id: q.t }, 'ghost')}</div><small>${total} left. Each answer sharpens the advice.</small></div>`, 'askbox') : '';
    const goals = p.goals.map(s => `<li data-key="${esc(s.id)}"><button class="goalrow" data-a="go" data-id="goals">${gring(s)}<span><b>${esc(s.title)}</b>${s.far ? '<i class="far">long haul</i>' : ''}<small>${esc(weakText(s)) || (s.luck ? 'Down to luck: donate Cloud Vials' : s.how ? 'See how to get it' : 'Ready')}</small></span></button></li>`).join('');
    const now2 = p.alloc.conflicts.filter(c => c.now);
    const warn = now2.length ? box('Do not spend these', `<ul class="plain">${now2.slice(0, 4).map(c => `<li class="cf">${slot(c.item, E.fmt(c.own))}<div><b>${esc(c.item)}: ${E.fmt(c.near - c.own)} short</b><small>${ent(c.by).filter(([k]) => !p.alloc.isFar(k)).map(([k, v]) => `${E.fmt(v)} for ${esc(k)}`).join(', ')}</small></div></li>`).join('')}</ul>`, 'warn') : '';
    const gd = E.guides(P).slice(0, all ? 9 : 3), tips = gd.length ? box('Tips from player guides', `<ul class="plain tips">${gd.map(g => `<li><b>${esc(g.t)}</b><p>${esc(g.why)}</p><div class="meta"><a class="tag guide" href="${esc(g.by[1])}" target="_blank" rel="noopener">${esc(g.by[0])}</a>${g.check ? cite(g.check) : ''}</div></li>`).join('')}</ul><p class="mut">Player opinion, kept apart from wiki facts. Each tip was checked against the vault where a mechanic is involved.</p>`) : '';
    return hd('Do now', where) + `<div class="cols"><div class="main-col">${main}${list}${fields}</div><aside class="side">${qbox}${goals ? box('Your goals', `<ul class="plain">${goals}</ul>`) : ''}${warn}${tips}</aside></div>`;
  };
  App.actions.skipQ = d => App.commit('Skipped. You can set it later in your bag.', P => { (P.skipQ ||= {})[d.id] = true; }, true);

  // ---------- guided setup, one question per screen ----------
  const S = () => App.ui.su;
  const pickBtn = (k, v, t, sub, ico = '') => `<button class="bigpick ${S()[k] === v ? 'on' : ''}" data-a="suSet" data-k="${k}" data-v="${esc(v)}">${ico}<b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
  const suggest = () => { const b = E.parseNum(S().bees) || 0, h = E.parseNum(S().honey); return keys(App.G.equipment).map(n => ({ n, e: App.G.equipment[n] })).filter(({ n, e }) => !e.gone && e.slot !== 'planter' && e.cost.Honey && (!b || (E.gateOf[e.shop] || 0) <= b) && (!h || (e.cost.Honey >= h * 0.15 && e.cost.Honey <= h * 25)) && !App.P.owned[n]).sort((x, y) => x.e.cost.Honey - y.e.cost.Honey).slice(0, 8); };
  const SCREENS = [
    () => `<h2>How many bees do you have?</h2><p class="mut">It is at the top of the bee tab in game.</p><input id="su-in" class="bigin" inputmode="numeric" data-i="su" data-k="bees" value="${esc(S().bees || '')}" placeholder="like 44">`,
    () => `<h2>What color is your hive?</h2><div class="bigpicks">${pickBtn('color', 'Red', 'Red')}${pickBtn('color', 'Blue', 'Blue')}${pickBtn('color', 'White', 'White')}${pickBtn('color', '', 'Mixed or not sure', 'Totally fine')}</div>`,
    () => `<h2>How do you usually play?</h2><div class="bigpicks">${pickBtn('mode', 'macro', 'Mostly macro', 'Away from the keyboard')}${pickBtn('mode', 'mixed', 'A bit of both')}${pickBtn('mode', 'manual', 'I play by hand')}</div>`,
    () => `<h2>How much honey do you have?</h2><p class="mut">Short forms work: 250M, 1.2B.</p><input id="su-in" class="bigin" inputmode="decimal" data-i="su" data-k="honey" value="${esc(S().honey || '')}" placeholder="like 116.4B">`,
    () => `<h2>What do you want next?</h2><p class="mut">Pick one or more. These fit where you are. You can change them any time.</p><div class="bigpicks">${suggest().map(({ n, e }) => `<button class="bigpick ${S().goals.includes(n) ? 'on' : ''}" data-a="suGoal" data-id="${esc(n)}">${Icon.gear(n, e.slot)}<b>${esc(n)}</b><small>${E.fmt(e.cost.Honey)} Honey</small></button>`).join('') || '<p class="mut">No gear matches that yet. You can add goals later.</p>'}</div>`,
  ];
  const draw = () => App.sheet(`<div class="wiz" data-key="w${S().i}"><div class="dots">${SCREENS.map((_, k) => `<i class="${k <= S().i ? 'on' : ''}"></i>`).join('')}</div>${SCREENS[S().i]()}<div class="row spread">${S().i ? btn('Back', 'suGo', { by: -1 }, 'ghost') : btn('Import a file instead', 'import', {}, 'ghost')}<span class="row">${btn("Skip", 'suGo', { by: 1, skip: 1 }, 'ghost')}${btn(S().i === SCREENS.length - 1 ? 'Finish' : 'Next', 'suGo', { by: 1 }, 'green big')}</span></div></div>`);
  App.openSetup = () => { const P = App.P, fresh = App.isExample; App.ui.su = { i: 0, fresh, bees: fresh ? '' : String(P.beeCount || E.placed(P) || ''), color: fresh ? '' : P.style.color, mode: fresh ? 'mixed' : P.style.mode, honey: fresh || !E.known(P.inv.Honey) ? '' : String(P.inv.Honey), goals: [] }; App.ui.sheet = null; draw(); document.getElementById('su-in')?.focus(); };
  App.inputs.su = (d, el) => { S()[d.k] = el.value; };
  Object.assign(App.actions, {
    suSet: d => { S()[d.k] = d.v; draw(); },
    suGoal: d => { const g = S().goals, i = g.indexOf(d.id); i < 0 ? g.push(d.id) : g.splice(i, 1); draw(); },
    suGo: d => {
      const s = S();
      if (+d.by > 0 && !d.skip) { if (s.i === 0 && s.bees && !(E.parseNum(s.bees) >= 1 && E.parseNum(s.bees) <= 50)) return App.toast('Bees are between 1 and 50'); if (s.i === 3 && s.honey && E.parseNum(s.honey) === undefined) return App.toast('Use a number like 250M or 1.2B'); }
      if (s.i + (+d.by) >= SCREENS.length) return finish();
      s.i += +d.by; draw(); document.getElementById('su-in')?.focus();
    },
  });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'su-in') { e.preventDefault(); App.actions.suGo({ by: 1 }); } });
  const finish = () => {
    const s = S(), bees = E.parseNum(s.bees), honey = E.parseNum(s.honey);
    if (s.fresh) { App.P = E.blank(); App.P.name = 'My hive'; App.isExample = false; App.hist = []; }
    App.commit('All set', P => { if (bees) { P.beeCount = bees; P.hive.slots = Math.max(P.hive.slots || 25, Math.min(50, bees)); } if (honey !== undefined) P.inv.Honey = honey; P.style.color = s.color; P.style.mode = s.mode; for (const n of s.goals) if (!P.goals.some(g => g.id === n)) P.goals.push({ type: 'equip', id: n }); }, true);
    if (s.fresh) App.save(); // commit skips saving when every screen was skipped
    App.close(); App.go('plan'); App.toast('All set. Start with the card at the top.');
  };
})(globalThis);
