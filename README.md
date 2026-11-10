# Runway

Play it at https://deepunyk.github.io/runway/. The story behind it: [Runway: A Game About Starting a Company](https://www.deepaknayak.online/blog/runway-a-startup-game).

A startup strategy game: take a company from a garage to Series A in one sitting (about an hour, 36 monthly turns). You manage top-down pixel-art offices: build rooms, hire into seats, appoint heads of department, and open offices in other cities. Drag to pan, scroll to zoom. Browser-only, saves locally in IndexedDB, no server.

## Develop

```sh
npm install
npm run dev            # http://localhost:5173
node scripts/simulate.ts 300   # balance check: bots play many runs, prints outcome stats
```

## Publish (free)

```sh
npm run build          # outputs dist/ with relative paths
cd dist && zip -r ../runway.zip . && cd ..
```

Upload `runway.zip` to itch.io as an HTML game ("This file will be played in the browser"). GitHub Pages, Netlify or Cloudflare Pages also work: serve `dist/`.

## Layout

- `src/game/` — the simulation, with no UI code: `sim.ts` (monthly turn), `core.ts` (formulas), `events.ts` (inbox decisions), `data.ts` (tunable numbers), `save.ts` (IndexedDB saves, export/import).
- `src/game/storylines.ts` — multi-step story arcs: each company draws two, and later steps depend on earlier choices.
- `src/game/offices.ts` — cities, rooms, seats, heads of department and the founder's time.
- `src/world/` — the Phaser office view: room furniture and decision anchors (`layout.ts`), props drawn in code (`textures.ts`), the scene (`OfficeScene.ts`).
- `src/ui/` — React HUD, panels and dialog box over the world.
- `public/assets/` — Kenney CC0 sprite sheets; see `CREDITS.txt`.
- `docs/genre-research.md` — design research and decisions.

Saves carry a `version`. When `GameState` changes shape, bump `SAVE_VERSION` in `sim.ts` and add a migration step in `save.ts`.
