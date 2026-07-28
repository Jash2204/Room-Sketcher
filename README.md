# RoomSketcher — 3D Room & Furniture Planner

A browser-based room planner. Draw one or more rooms to real-world
measurements, cut doors and windows into the walls, drag furniture from a
catalogue of 60+ pieces, and arrange everything in 3D — with collision
detection, ergonomic clearance checks, surface stacking, wall mounting, undo/
redo, and local-first autosave. Runs entirely in the browser; no account, no
server, nothing leaves your machine.

Built on a rigorous, framework-agnostic core engine: all geometry, validation,
and history live in pure TypeScript, unit-tested without a browser or GPU, with
a thin react-three-fiber layer rendering on top.

> ⚠️ **License:** RoomSketcher is free for **personal, non-commercial use only**.
> Use by or for a business/organisation is not permitted. See [LICENSE](LICENSE).

## Running it

Requires [Node.js](https://nodejs.org) 20.19+ (or 22.12+). No backend needed —
the app is fully local-first (IndexedDB autosave).

```bash
npm install
npm run dev        # → http://localhost:5173  (Windows: double-click start.bat)
npm test           # 170+ unit + integration tests (Vitest)
npm run lint       # ESLint (includes the /core purity rule)
npm run typecheck  # TypeScript strict
npm run build      # production build
```

On Windows you can simply double-click **`start.bat`**, which installs
dependencies on first run, starts the dev server, and opens the app.

## Architecture

```
src/
  shared/       canonical types + zod v4 schemas (the authority on valid data)
  core/         pure TS scene engine — NO three.js, NO react (ESLint-enforced)
  catalogue/    furniture presets (cited clearances) + starter templates
  engine/       react-three-fiber renderer — a thin view over the store
  ui/           react panels, toolbar, zustand store (single source of truth)
  persistence/  IndexedDB implementation of the /core repository interfaces
```

**The sacred boundary:** all geometry math, unit conversion, rotation,
validation, collision, stacking, clearances, undo/redo, and serialization live
in [`src/core`](src/core/README.md) with zero framework imports, unit-testable
in Node without a browser or GPU. The 3D layer renders the store; it is not
the store. See `src/core/README.md` for the module map and the contractual
conventions (Y-up right-handed, YXZ euler, metres-internally, dims-canonical).

**State flow:** every mutation is a data-only `Command` (inverse captured
before applying) executed through a `CommandHistory`. Continuous gestures
(gizmo drags, scrubs) mutate transient state and coalesce into exactly one
command at gesture end — one gesture = one undo step.

**Backend seam (interfaces only, not implemented):** `src/core/services.ts`
defines `ProjectRepository`, `CustomPresetRepository`, `AuthService`, and
`AssetStore`. The app runs against the IndexedDB implementations in
`src/persistence`; a cloud backend could implement the same interfaces later
without touching core, engine, or UI.

## Features

- **Multiple rooms**: a project holds any number of rooms laid out in a shared
  world (each room has its own dimensions, walls, doors/windows, and furniture).
  Room tabs switch/add/duplicate/rename/delete rooms; the active room is edited
  at the world origin while other rooms render dimmed alongside (click one to
  activate it). Furniture belongs to a room (stored in its local frame); every
  edit is scoped to the active room. Schema v3 with automatic migration
  (a v1/v2 single-room save becomes `rooms[0]`)
- Room setup (W/D/H), wall-segment data model with stable ids, floor/wall colours
- **Non-rectangular rooms**: subtract rectangular cut-outs from any corner
  (L-shapes; overlapping cuts union into staircase shapes for closets/entry
  steps). The floor polygon is traced in `/core` (`roomPlan.ts`); containment,
  collision, clearance, stats, wall mounting, and edge snapping are all
  polygon-aware. Schema v2 with automatic migration of older saves
- **Wall editor mode** (🧱 Walls): select any wall in the viewport or the wall
  list, then move it (grow/shrink or type an exact position), add a rectangular
  jog (alcove out / recess in — 4 walls), or remove a jog. All edits run through
  `/core` (`wallEdit.ts`) with rectilinear-polygon validation (no
  self-intersection, minimum edge/area), each as one undoable command;
  wall-mounted items re-flush to their nearest wall after a reshape
- **Doors & windows**: add doors and windows to any wall (in Walls mode), with
  editable position-along-wall / width / height / sill. The solid wall is
  decomposed in `/core` (`openings.ts`) into panels around each hole (leaving a
  lintel and, for windows, a sill strip); the renderer draws a wood door leaf
  or a translucent glass pane. Openings are carried across wall moves by
  nearest-wall matching and round-trip through save/load
- **Bounded camera panning**: arrow keys pan the view in the ground plane
  (clamped to the room + a margin so you can't fly away), Home / ⌂ Recenter
  returns to centre
- Renderer-side wall fading (walls between camera and room fade out)
- Data-driven catalogue (60+ presets across seating, bedroom, dining, living,
  kitchen, bathroom, storage, office, outdoor, decor), searchable and
  filterable by category chips; custom user presets (own dims / mount /
  category / colour)
- **Per-item configuration**: rename and recolour any placed item (with
  reset-to-preset-default); the override is stored on the item, threaded into
  the parametric model, undoable, and round-trips through save/load
- **Procedural parametric furniture models** (`src/engine/models.tsx`): sofas
  with cushions/armrests, beds with headboards and pillows, tables and chairs
  with legs, wardrobes with doors and handles, bookshelves with books, glowing
  lamp shades, plants, TVs, plus kitchen appliances (fridge, stove, cabinets,
  island), bathroom fixtures (toilet, sink, tub, glass shower), and outdoor
  pieces (parasol, lounger) — composed from primitives, no external assets.
  Detail sizes derive from real-world metres, so resizing keeps proportions.
  Unknown/custom presets fall back to the plain box proxy
- Rugs and similar flat items opt out of collision (`collides: false` on the
  preset) so furniture can legitimately overlap them
- Drag-to-place with red/green ghost preview + click-to-arm + keyboard placement
- Selection (click, shift multi-select), move/rotate/scale gizmos (T/R/S)
- Dims-as-truth scaling (visual size and stored size cannot disagree)
- Snap-to-floor via world-space AABB — correct under any yaw/pitch/roll
- Live bidirectional numeric editing: type or scrub-to-edit; NaN-proof clamping
- Grid snap, 15° angle snap, edge/centre snapping to items and walls
- OBB collision detection (off / warn / block modes), keep-in-room constraint
- Surface stacking (`supportId`): cycle-proof, dependants move with and drop on
  delete; wall mounting: flush snap, slide along walls, height-off-floor
- Clearance validation with overlays — defaults cited from Panero & Zelnik,
  _Human Dimension & Interior Space_ (1979)
- Align / distribute / align-to-wall, group/ungroup, lock, duplicate,
  copy/paste (cross-project via localStorage)
- Undo/redo command history with gesture coalescing (Ctrl+Z / Ctrl+Shift+Z)
- 2D orthographic floor-plan view, camera presets, frame-selection
- Measurement overlays in the active display unit (m / cm / mm / ft-in)
- Deterministic save/load (byte-identical resave), `schemaVersion` + migration
  from the original prototype's v0 format, validation with visible warnings —
  unknown presets render as proxy boxes, never vanish
- IndexedDB autosave (refresh loses nothing), project manager
  (open/rename/delete/duplicate), starter templates loaded through the
  validated import path, shopping-list/BOM view + CSV export
- Live room stats (floor area, occupied, % free)

**Not yet built (the seams exist):** cloud backend + accounts, GLTF art assets,
GLB/PNG/PDF export, free-form (non-rectilinear) polygon editing, a first-person
walkthrough camera, marquee select, and a mobile/touch UI. Performance
hardening for 100+ items (instancing, on-demand rendering) is a future step;
the parametric scene is light enough that current desktop browsers handle
typical room sizes comfortably.

## Testing

170+ tests run in Node (no browser or GPU needed) thanks to the pure `/core`
boundary:

- `src/core/*.test.ts` — rotation round-trips, unit conversion (incl. ft-in
  parsing), OBB SAT collision, rotated snap-to-floor, wall snapping, surface
  stacking + cycle prevention, clearance math, wall editing, door/window panel
  decomposition, command history + gesture coalescing, and serialization
  determinism + schema migration + repair-with-warnings
- `src/ui/store.test.ts` — the critical flows end-to-end at state level:
  place → gesture-move → edit dims → save → reload → **deep-equal scene**;
  block-mode gesture revert; grouping; room resize; per-item recolour/rename;
  doors/windows; and multiple rooms (add / switch / remove+undo / duplicate)
- `src/catalogue/*.test.ts` — catalogue integrity and every template imports
  cleanly through the validated path
- `scripts/*.mjs` — optional headless-Chrome smoke tests (via `puppeteer-core`
  and your installed Chrome; override the binary with the `CHROME` env var)
  that screenshot the 2D/3D views for furniture, the wall editor, doors/windows,
  and multiple rooms

## Tech stack

React 19 + TypeScript (strict) · three.js via react-three-fiber + drei ·
Zustand · Zod (runtime validation) · IndexedDB (idb) · Vite · Vitest · ESLint +
Prettier. Exact, verified-compatible versions are pinned in `package.json`.

## License

**Personal, non-commercial use only.** You may use, copy, and modify
RoomSketcher for your own personal, non-commercial purposes. Use by or on behalf
of any business, company, or other organisation — including internal business
use — is **not permitted** without a separate written license. See the full
terms in [LICENSE](LICENSE).
