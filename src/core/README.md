# /core — the framework-agnostic scene engine

Everything in this directory is **pure TypeScript**: no three.js, no react, no
zustand, no DOM (ESLint enforces this via `no-restricted-imports`). It is unit
testable in Node without a browser or GPU.

## Contractual conventions

- **Coordinate system:** Y-up, right-handed (three.js default). Origin =
  centre of the room floor. X = width, Z = depth, Y = height.
- **Rotation:** intrinsic Euler, order **yaw (Y) → pitch (X) → roll (Z)** —
  three.js Euler order `'YXZ'`. Stored in **radians**; degrees exist only at
  the UI boundary. `rotationEuler = {x: pitch, y: yaw, z: roll}`.
  Combined matrix: `R = Ry(yaw) · Rx(pitch) · Rz(roll)` (see `math.ts`).
- **Units:** every stored length is **metres**. `units.ts` converts to
  m / cm / mm / ft-in for display only.
- **Dims are canonical:** `PlacedItem.dims` (W/D/H metres) is the single
  source of truth for size; render scale is always derived from dims. A gizmo
  scale-drag writes back to dims (clamped) — visual size and stored size can
  never disagree.
- **Position** is the centre of the item's local bounding box.
- **Front:** an item's front is its local **+Z** face (clearance zones and
  wall mounting rely on this).
- **Snap-to-floor** rests the bottom of the item's **world-space AABB** on the
  floor (or on the support's top surface) — correct under any rotation.
- **Undo granularity:** one user gesture = one `Command`. Continuous gestures
  coalesce: mutate transiently, then `history.record()` a single command built
  from {gesture-start state} → {final state}.

## Module map

| Module             | Responsibility |
| ------------------ | -------------- |
| `math.ts`          | Vec3 ops, deg/rad, the canonical YXZ rotation matrix |
| `geometry.ts`      | OBB/AABB construction, SAT intersection (3D + floor-plane 2D) |
| `units.ts`         | Display-unit conversion & parsing (m/cm/mm/ft-in) |
| `validation.ts`    | NaN-proof clamping of dims/positions/room sizes |
| `placement.ts`     | Rotated resting-Y, top surfaces, keep-in-room clamping |
| `walls.ts`         | Wall segments for rect rooms (stable ids), wall-mount snapping |
| `commands.ts`      | Data-only command pattern, inverse capture, `CommandHistory` |
| `scene.ts`         | Command builders: add/remove/duplicate/group/lock/room resize |
| `serialization.ts` | Deterministic stable JSON, `schemaVersion` migrations (v0 = prototype format), zod-validated load with warnings |
| `collision.ts`     | OBB collision, room-bounds check, placement validity |
| `snapping.ts`      | Grid/angle/edge-and-centre snapping |
| `stacking.ts`      | Surface stacking (`supportId`), cycle prevention, dependants |
| `clearance.ts`     | Clearance zones + violation detection |
| `stats.ts`         | Floor area / occupancy / free % |
| `bom.ts`           | Shopping list aggregation + CSV export |
| `align.ts`         | Align & distribute multi-selections |
| `services.ts`      | Backend seams: `ProjectRepository`, `AuthService`, `AssetStore` |
