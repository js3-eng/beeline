// Assembles src/ and data/ into:
//   dist/Beeline.html              offline app, example account, drawn icons only (shareable)
//   dist/Beeline - my account.html offline app, starts with data/my-account.json
//   dist/site/index.html       the public website: example account, wiki images
//   dist/web/                      page + data files for publishing as an artifact (no personal data)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const R = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8'), out = (f, s) => { fs.mkdirSync(path.dirname(path.join(R, 'dist', f)), { recursive: true }); fs.writeFileSync(path.join(R, 'dist', f), s); };
const js = ['engine', 'icons', 'app', 'views', 'plan', 'hive', 'ask'].map(f => rd(`src/${f}.js`)).join('\n').replace(/<\/script/gi, '<\\/script');
const fonts = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Grandstander:wght@700;800&family=Source+Sans+3:wght@600;700;800&display=swap">';
const data = (id, s) => `<script type="application/json" id="${id}">${s.replace(/</g, '\\u003c')}</script>\n`;
const body = extra => `<title>Beeline</title>
<meta name="claude:viewport-fit-sides" content="cover">
${fonts}
<style>
${rd('src/style.css')}</style>
<div class="top"><div class="logo"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3l25 14.5v29L32 61 7 46.5v-29Z" fill="#ffc53a" stroke="#26323a" stroke-width="4"/><path d="M14 38C22 22 34 22 40 30s10 4 12-6" fill="none" stroke="#26323a" stroke-width="4" stroke-dasharray="1 8" stroke-linecap="round"/><circle cx="52" cy="22" r="5" fill="#26323a"/></svg>Beeline</div><div id="hud"></div></div>
<nav id="tabs" role="tablist" aria-label="Sections"></nav>
<main id="main"></main>
<p class="foot">Facts from the Bee Swarm Simulator Wiki, CC BY-SA 3.0. Game artwork belongs to its creators. Fan-made. Not affiliated with Onett or Roblox.</p>
<dialog id="sheet" aria-label="Details"></dialog><div id="toast" role="status" hidden></div>
<input type="file" id="file" accept=".json,application/json" hidden><input type="file" id="shots" accept="image/png,image/jpeg,image/webp" multiple hidden>
${extra}<script>
${js}
App.boot();
</script>
`;
const page = extra => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>${body(extra)}</body></html>`;
const base = data('d-game', rd('data/game.json')) + data('d-corpus', rd('data/corpus.json')) + data('d-example', rd('data/example.json'));
const img = fs.existsSync(path.join(R, 'data/images.json')) ? rd('data/images.json') : '{}';
out('Beeline.html', page(base)); out('site/index.html', page(base + data('d-img', img)));
if (fs.existsSync(path.join(R, 'data/my-account.json'))) out('Beeline - my account.html', page(base + data('d-img', img) + data('d-account', rd('data/my-account.json'))));
out('web/index.html', body('')); out('web/images.json', img); for (const f of ['game', 'corpus', 'example']) out(`web/${f}.json`, rd(`data/${f}.json`));
for (const f of fs.readdirSync(path.join(R, 'dist'))) console.log(f, fs.statSync(path.join(R, 'dist', f)).size);
