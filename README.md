# DUSTLINE

Side-view motocross for phones: landscape, two thumbs, real weight, instant retry.

- `index.html` — shell and screens
- `js/physics.js` — terrain + rigid-body bike (suspension travel, grip/slip, wheel spin, rider weight shift)
- `js/render.js` — canvas renderer
- `js/levels.js` — palettes and the track composer (12 levels + endless)
- `js/game.js` — state, input, HUD, ghost, editor, audio
- `test/` — headless physics and level checks (`node test/sim.js`, `node test/levels.js`)

Run locally: `python3 -m http.server` in this folder, open on a phone in landscape.
