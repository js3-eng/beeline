// Copies the shareable build to _site/index.html and refuses to publish a personal one.
import fs from 'node:fs';
const s = fs.readFileSync('dist/Beeline.html', 'utf8');
if (s.includes('id="d-account"') || s.includes('id="d-img"') || /[A-Z]:[\/]+Users[\/]/i.test(s)) throw new Error('Personal data in the public build, not publishing');
for (const id of ['d-game', 'd-corpus', 'd-example']) if (!s.includes(`id="${id}"`)) throw new Error('Incomplete build: ' + id);
fs.mkdirSync('_site', { recursive: true }); fs.writeFileSync('_site/index.html', s);
