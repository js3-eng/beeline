# Beeline

A Bee Swarm Simulator progression companion. Open `dist/Beeline - my account.html` (your account) or `dist/Beeline.html` (example account, safe to share). Both work offline with no server.

## Layout
- `tools/extract.mjs` reads the Obsidian vault (read-only) into `data/game.json` and `data/corpus.json`. Each fact keeps its wiki page and revision.
- `src/engine.js` is the progression engine: pure functions, no DOM.
- `src/icons.js`, `app.js`, `views.js`, `plan.js`, `hive.js`, `ask.js`, `style.css` are the app.
- `tools/audit.mjs` cross-checks the data against the vault's separately rendered text.
- `tools/images.mjs` fetches wiki thumbnails into `data/img`. That artwork belongs to the game's creators, who can ask for it to be removed. The website, your own build and the private page use it; `dist/Beeline.html` uses drawn icons only.
- `tools/build.mjs` writes `dist/`.
- `data/my-account.json` is your starting account. Personal, so leave it out if you share the folder.

## Rebuild
    node tools/extract.mjs
    node --test "test/*.cjs"
    node tools/build.mjs

Wiki text: Bee Swarm Simulator Wiki contributors, CC BY-SA 3.0, condensed and restructured. Not affiliated with Onett or Roblox.
