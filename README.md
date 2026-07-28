# RoomSketcher — 3D Room & Furniture Planner

A web-based room planner: set room dimensions, drag furniture from a catalogue,
arrange it in 3D with real-world measurements, and adjust every item's size,
rotation, and position — with collision detection, ergonomic clearance
validation, surface stacking, wall mounting, and local-first persistence.

Built as a production rewrite of a single-file prototype, with a rigorous,
framework-agnostic core engine.

## Running it

```bash
npm install
npm run dev        # → http://localhost:5173  (Windows: double-click start.bat)
npm test           # 106 unit + integration tests (Vitest)
npm run lint       # ESLint (includes the /core purity rule)
npm run typecheck  # TypeScript strict
npm run build      # production build
```

Node ≥ 20.19 required. No backend needed — the app is fully local-first
(IndexedDB autosave).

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

**Backend seam (milestone 6, not yet implemented):** `src/core/services.ts`
defines `ProjectRepository`, `CustomPresetRepository`, `AuthService`, and
`AssetStore`. The app runs against the IndexedDB implementations in
`src/persistence`; a cloud backend implements the same interfaces later
without touching core, engine, or UI.

## Feature status

Implemented and tested:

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
  *Human Dimension & Interior Space* (1979)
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

Deferred (seams exist): cloud backend + auth (milestone 6), GLTF assets,
GLB/PNG/PDF export, doors/windows (`WallSegment.openings`), free-form polygon
editing (corner cut-outs cover L/staircase rooms today), walkthrough camera,
marquee select, mobile UX. Performance hardening for 100+ items (instancing, on-demand
rendering) is milestone 7; the parametric scene is light enough that current
Chrome handles typical room sizes comfortably.

## Testing

- `src/core/*.test.ts` — rotation round-trips, unit conversion (incl. ft-in
  parsing), OBB SAT, rotated snap-to-floor, wall snapping, stacking + cycle
  prevention, clearance math, command history + coalescing, serialization
  determinism + v0 migration + repair-with-warnings
- `src/ui/store.test.ts` — the critical flow end-to-end at state level:
  place → gesture-move → edit dims → save → reload → **deep-equal scene**;
  block-mode gesture revert; grouping; room resize re-flushing wall items
- `src/catalogue/templates.test.ts` — every template imports cleanly through
  the validated path
- `scripts/visual-check.mjs` / `scripts/closeup-check.mjs` — headless-Chrome
  smoke tests (via `puppeteer-core` + your installed Chrome; override the
  binary with the `CHROME` env var): load the furnished template, screenshot
  the 3D and 2D views, click-select the sofa, and frame it

## Version pins (verified compatible at install time)

react 19.2.7 · three 0.185.1 · @react-three/fiber 9.6.1 (requires React ≥19)
· @react-three/drei 10.7.7 (requires r3f 9) · zustand 5.0.14 · zod 4.4.3 ·
idb 8.0.3 · TypeScript 6.0.3 · Vite 8.1.5 · Vitest 4.1.10
