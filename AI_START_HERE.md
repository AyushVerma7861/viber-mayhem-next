# VIBER MAYHEM — Four-Game Local Preview

This is an isolated local copy of `AyushVerma7861/viber-mayhem-render-playtest`, branch `codex/render-playtest`, starting at commit `07dbc2119943790d010128eaf774b598a519f89d` (Pizza Party private-room release). It contains one local menu for the four selected games:

1. Let Them Cook
2. Pizza Party
3. Pie in the Face — Bakery Visual Polish
4. Closing Bell — Camera Study

## Start the four-game preview

Requirements: Node.js 22.18 or newer.

1. Open a terminal in this project folder.
2. Run `npm ci` once.
3. Run `npm run dev` and keep that terminal open.
4. Open `http://127.0.0.1:5173/?four-game-preview=1` in a browser.
5. Use the mini-game picker, then press **Play**. The two selected standalone builds show a **LOCAL PLAYTEST · BOTS ONLY** label. Use **Back to menu** above the game to stop it and return.

To open the normal local app without the two experiments, use `http://127.0.0.1:5173/`.

## Compatibility boundary

- Let Them Cook and Pizza Party are the two game IDs known to the existing room server at this base commit.
- Pie in the Face and Closing Bell open inside a same-origin iframe from their copied standalone HTML files. The wrapper unloads the iframe when returning to the menu.
- Pie and Closing Bell are **local bot playtests only** here. Their presence in the picker does not add network messages, room-server simulations, online matchmaking, or multiplayer compatibility.
- The four-game picker requires the local Vite development server and `?four-game-preview=1`. The server-rendered online app does not enable this preview mode.
- Keep the selected HTML builds intact. Their SHA-256 hashes are recorded in `STATUS.md`. For deeper iterative work, inspect/import each standalone game's editable source project before replacing the iframe adapter.
- Do not deploy or push this local copy as a production change. Online support for Pie or Closing Bell requires separate authoritative server work and verification.

## Where to continue

- Let Them Cook and shared menu: `src/`
- Pizza Party and its current room-side simulation: `pizza-party/` and `server/pizza-round.ts`
- Room/server integration: `server/` and `src/online-*`
- Selected standalone Pie build: `public/local-playtests/pie-bakery-visual-polish.html`
- Selected standalone Closing Bell build: `public/local-playtests/closing-bell-camera-study.html`
- Local-only menu/iframe adapter: `src/hub.ts`, `src/main.ts`, `src/local-playtest.ts`, and `src/local-playtest.css`
