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
5. Use the mini-game picker, then press **Play**. Closing Bell remains a local bot playtest; Pie in the Face now launches the authoritative online iframe when played from the shared lobby. Use **Back to menu** above the game to stop it and return.

To open the normal local app without the two experiments, use `http://127.0.0.1:5173/`.

## Compatibility boundary

- Let Them Cook, Pizza Party, Closing Bell and Pie in the Face are game IDs known to the room server.
- Pizza Party and Pie in the Face open inside same-origin iframes. Both use authoritative room-side simulations; the wrapper unloads the iframe when returning to the menu.
- Closing Bell remains a local bot playtest in this local copy. Pie in the Face is **online multiplayer**: `server/pie-round.ts` owns the match, and the iframe in `public/pie/index.html` renders snapshots.
- The four-game picker requires the local Vite development server and `?four-game-preview=1`. The server-rendered online app does not enable this preview mode.
- Keep the selected HTML builds intact. Rebuild Pie after source changes with `npm run build:pie` inside `pie-game/`, then `npm run build` at the project root to publish `/pie/` into `online-dist/`.
- Do not deploy or push this local copy as a production change without the normal review. The online pie room has been smoke-tested with two simulated clients (`npm run test:pie-e2e` while a server is running).

## Where to continue

- Let Them Cook and shared menu: `src/`
- Pizza Party and its current room-side simulation: `pizza-party/` and `server/pizza-round.ts`
- Pie in the Face and its room-side simulation: `pie-game/` and `server/pie-round.ts`
- Room/server integration: `server/`, `src/online-*`, `src/pie-screen.ts`, and `tools/pie-e2e.mjs`
- Online Pie build source: `pie-game/src/pie/`; published single-file build: `public/pie/index.html`
- Selected standalone Closing Bell build: `public/local-playtests/closing-bell-camera-study.html`
- Local-only menu/iframe adapter: `src/hub.ts`, `src/main.ts`, `src/local-playtest.ts`, and `src/local-playtest.css`
