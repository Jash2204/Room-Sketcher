/**
 * Procedural parametric furniture models — composed from primitives, no
 * external assets, fully offline. Every model lives in the UNIT cube
 * (x/y/z ∈ [-0.5, 0.5]); the item group scales it by dims, so dims stay the
 * single source of truth. Detail sizes are computed from real-world metres
 * (e.g. a 5 cm table leg) and normalised by dims, so proportions stay
 * sensible when the user resizes an item.
 *
 * Conventions (must match /core): front = local +Z, bottom = y −0.5.
 */
import { createContext, useContext, useMemo, type JSX } from 'react';
import { Color } from 'three';
import type { Dims, FurniturePreset } from '@shared/types';

/** Shared material state: selection/collision tint, lock transparency. */
export interface PartShading {
  /** When true the emissive tint overrides part-local emissives. */
  override: boolean;
  emissive: string;
  emissiveIntensity: number;
  transparent: boolean;
  opacity: number;
}

const defaultShading: PartShading = {
  override: false,
  emissive: '#000000',
  emissiveIntensity: 1,
  transparent: false,
  opacity: 1,
};

export const ShadingContext = createContext<PartShading>(defaultShading);

/** Lighten (amt > 0, toward white) or darken (amt < 0, toward black). */
function tint(hex: string, amt: number): string {
  const c = new Color(hex);
  if (amt >= 0) c.lerp(new Color('#ffffff'), Math.min(amt, 1));
  else c.lerp(new Color('#000000'), Math.min(-amt, 1));
  return `#${c.getHexString()}`;
}

interface PartMaterialProps {
  color: string;
  roughness?: number;
  metalness?: number;
  /** Part-local glow (lamp shades, screens); suppressed while tinted. */
  emissive?: string;
  emissiveIntensity?: number;
  /** Translucent (glass panels); lock transparency still takes precedence. */
  glass?: boolean;
}

function PartMaterial({
  color,
  roughness = 0.85,
  metalness = 0,
  emissive,
  emissiveIntensity,
  glass = false,
}: PartMaterialProps) {
  const s = useContext(ShadingContext);
  const e = s.override ? s.emissive : (emissive ?? '#000000');
  const ei = s.override ? s.emissiveIntensity : (emissiveIntensity ?? 1);
  const transparent = s.transparent || glass;
  const opacity = s.transparent ? s.opacity : glass ? 0.3 : 1;
  return (
    <meshStandardMaterial
      color={color}
      roughness={roughness}
      metalness={metalness}
      emissive={e}
      emissiveIntensity={ei}
      transparent={transparent}
      opacity={opacity}
    />
  );
}

interface BoxProps extends PartMaterialProps {
  /** centre position in unit space */
  p: [number, number, number];
  /** size in unit space */
  s: [number, number, number];
  castShadow?: boolean;
}

function B({ p, s, castShadow = true, ...mat }: BoxProps) {
  return (
    <mesh position={p} castShadow={castShadow} receiveShadow>
      <boxGeometry args={s} />
      <PartMaterial {...mat} />
    </mesh>
  );
}

interface CylProps extends PartMaterialProps {
  p: [number, number, number];
  rTop: number;
  rBottom: number;
  h: number;
  segments?: number;
}

function Cyl({ p, rTop, rBottom, h, segments = 16, ...mat }: CylProps) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <cylinderGeometry args={[rTop, rBottom, h, segments]} />
      <PartMaterial {...mat} />
    </mesh>
  );
}

interface ModelProps {
  dims: Dims;
  color: string;
  presetId: string;
}

/** Fraction of the unit axis that `metres` occupies, clamped. */
const frac = (metres: number, axisSize: number, max = 0.9) =>
  Math.min(metres / Math.max(axisSize, 0.01), max);

// ─────────────────────────────────────────────────────────────────────
//  Seating
// ─────────────────────────────────────────────────────────────────────

function Sofa({ dims, color, presetId }: ModelProps) {
  const seats = presetId === 'sofa-3seat' ? 3 : presetId === 'loveseat' ? 2 : 1;
  const arm = frac(0.14, dims.w, 0.2);
  const backD = frac(0.18, dims.d, 0.28);
  const legH = frac(0.06, dims.h, 0.1);
  const baseH = 0.42;
  const cushionH = frac(0.14, dims.h, 0.22);
  const base = tint(color, -0.15);
  const cushion = tint(color, 0.18);
  const backCushion = tint(color, 0.1);
  const leg = '#2b2019';
  const innerW = 1 - 2 * arm;
  const seatW = innerW / seats;
  const seatTop = -0.5 + legH + baseH;
  return (
    <group>
      {/* base + backrest + arms */}
      <B
        p={[0, -0.5 + legH + baseH / 2, 0.02]}
        s={[1 - 2 * arm, baseH, 0.96 - backD]}
        color={base}
      />
      <B p={[0, 0, -0.5 + backD / 2]} s={[1, 1 - legH, backD]} color={base} />
      <B p={[-0.5 + arm / 2, -legH / 2, 0.02]} s={[arm, 0.82, 0.96]} color={base} />
      <B p={[0.5 - arm / 2, -legH / 2, 0.02]} s={[arm, 0.82, 0.96]} color={base} />
      {/* seat cushions */}
      {Array.from({ length: seats }, (_, i) => (
        <B
          key={`s${i}`}
          p={[-innerW / 2 + seatW * (i + 0.5), seatTop + cushionH / 2, 0.04 + backD / 4]}
          s={[seatW - 0.02, cushionH, 0.9 - backD]}
          color={cushion}
          roughness={0.95}
        />
      ))}
      {/* back cushions */}
      {Array.from({ length: seats }, (_, i) => (
        <B
          key={`b${i}`}
          p={[-innerW / 2 + seatW * (i + 0.5), seatTop + cushionH + 0.14, -0.5 + backD + 0.05]}
          s={[seatW - 0.03, 0.34, 0.1]}
          color={backCushion}
          roughness={0.95}
        />
      ))}
      {/* legs */}
      {[-0.42, 0.42].map((x) =>
        [-0.4, 0.4].map((z) => (
          <B key={`${x}${z}`} p={[x, -0.5 + legH / 2, z]} s={[0.06, legH, 0.06]} color={leg} />
        )),
      )}
    </group>
  );
}

function Chair({ dims, color, presetId }: ModelProps) {
  const office = presetId === 'desk-chair';
  const seatY = frac(0.45, dims.h, 0.55) - 0.5;
  const seatT = frac(0.06, dims.h, 0.1);
  const wood = tint(color, -0.1);
  const seat = tint(color, 0.15);
  const legT = frac(0.045, dims.w, 0.09);
  return (
    <group>
      {/* seat */}
      <B p={[0, seatY + seatT / 2, 0.03]} s={[0.92, seatT, 0.86]} color={seat} roughness={0.9} />
      {office ? (
        <group>
          {/* centre post + base + casters */}
          <Cyl
            p={[0, (-0.5 + seatY) / 2, 0]}
            rTop={0.05}
            rBottom={0.05}
            h={seatY + 0.5}
            color="#3a3f46"
            metalness={0.6}
            roughness={0.4}
          />
          <Cyl
            p={[0, -0.47, 0]}
            rTop={0.4}
            rBottom={0.44}
            h={0.05}
            color="#2c3036"
            metalness={0.5}
            roughness={0.5}
          />
          {[0, 72, 144, 216, 288].map((deg) => {
            const a = (deg * Math.PI) / 180;
            return (
              <B
                key={deg}
                p={[Math.sin(a) * 0.4, -0.485, Math.cos(a) * 0.4]}
                s={[0.09, 0.05, 0.09]}
                color="#1d2126"
              />
            );
          })}
          {/* armrests */}
          <B p={[-0.44, seatY + 0.18, 0]} s={[0.07, 0.05, 0.5]} color="#2c3036" />
          <B p={[0.44, seatY + 0.18, 0]} s={[0.07, 0.05, 0.5]} color="#2c3036" />
          <B p={[-0.44, seatY + 0.09, -0.1]} s={[0.05, 0.16, 0.05]} color="#2c3036" />
          <B p={[0.44, seatY + 0.09, -0.1]} s={[0.05, 0.16, 0.05]} color="#2c3036" />
          {/* padded backrest */}
          <B p={[0, seatY + 0.36, -0.4]} s={[0.8, 0.55, 0.09]} color={seat} roughness={0.95} />
        </group>
      ) : (
        <group>
          {/* four legs */}
          {[-0.38, 0.38].map((x) =>
            [-0.36, 0.36].map((z) => (
              <B
                key={`${x}${z}`}
                p={[x, (seatY - 0.5) / 2, z]}
                s={[legT, seatY + 0.5, legT]}
                color={wood}
              />
            )),
          )}
          {/* back stiles + slats */}
          <B p={[-0.38, seatY + 0.28, -0.4]} s={[legT, 0.55, legT]} color={wood} />
          <B p={[0.38, seatY + 0.28, -0.4]} s={[legT, 0.55, legT]} color={wood} />
          <B p={[0, seatY + 0.44, -0.4]} s={[0.76, 0.1, legT * 0.8]} color={wood} />
          <B p={[0, seatY + 0.26, -0.4]} s={[0.76, 0.07, legT * 0.8]} color={wood} />
        </group>
      )}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Bedroom
// ─────────────────────────────────────────────────────────────────────

function Bed({ dims, color, presetId }: ModelProps) {
  const single = presetId === 'bed-single';
  const headD = frac(0.08, dims.d, 0.08);
  const frameH = 0.42;
  const mattressH = 0.34;
  const frame = tint(color, -0.35);
  const mattress = '#e8e4da';
  const duvet = tint(color, 0.35);
  const pillow = '#f2efe8';
  return (
    <group>
      {/* frame + headboard (head at −z) */}
      <B p={[0, -0.5 + frameH / 2, headD / 2]} s={[1, frameH, 1 - headD]} color={frame} />
      <B p={[0, 0, -0.5 + headD / 2]} s={[1, 1, headD]} color={frame} />
      {/* mattress */}
      <B
        p={[0, -0.5 + frameH + mattressH / 2, headD / 2 + 0.005]}
        s={[0.94, mattressH, 0.93 - headD]}
        color={mattress}
        roughness={0.95}
      />
      {/* duvet covers the lower two thirds */}
      <B
        p={[0, -0.5 + frameH + mattressH + 0.05, 0.17]}
        s={[0.97, 0.12, 0.62]}
        color={duvet}
        roughness={0.95}
      />
      {/* pillows */}
      {(single ? [0] : [-0.22, 0.22]).map((x) => (
        <B
          key={x}
          p={[x, -0.5 + frameH + mattressH + 0.07, -0.32]}
          s={[single ? 0.6 : 0.38, 0.1, 0.2]}
          color={pillow}
          roughness={0.95}
        />
      ))}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Tables & desks
// ─────────────────────────────────────────────────────────────────────

function Table({ dims, color, presetId }: ModelProps) {
  const topT = frac(0.045, dims.h, 0.12);
  const legT = frac(0.055, dims.w, 0.12);
  const legTz = frac(0.055, dims.d, 0.12);
  const top = tint(color, 0.08);
  const leg = tint(color, -0.25);
  const legX = 0.5 - legT / 2 - frac(0.03, dims.w, 0.05);
  const legZ = 0.5 - legTz / 2 - frac(0.03, dims.d, 0.05);
  const isDesk = presetId === 'desk';
  const apronH = frac(0.1, dims.h, 0.16);
  return (
    <group>
      <B p={[0, 0.5 - topT / 2, 0]} s={[1, topT, 1]} color={top} roughness={0.7} />
      {[-legX, legX].map((x) =>
        [-legZ, legZ].map((z) => (
          <B key={`${x}${z}`} p={[x, -topT / 2, z]} s={[legT, 1 - topT, legTz]} color={leg} />
        )),
      )}
      {/* apron rails under the top */}
      <B p={[0, 0.5 - topT - apronH / 2, -legZ]} s={[2 * legX, apronH, legTz * 0.7]} color={leg} />
      <B p={[0, 0.5 - topT - apronH / 2, legZ]} s={[2 * legX, apronH, legTz * 0.7]} color={leg} />
      {isDesk ? (
        /* modesty panel at the back */
        <B p={[0, 0.08, -legZ]} s={[2 * legX, 0.68, 0.04]} color={tint(color, -0.12)} />
      ) : null}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Storage
// ─────────────────────────────────────────────────────────────────────

function Wardrobe({ dims, color }: ModelProps) {
  const body = color;
  const door = tint(color, 0.1);
  const handle = '#c9b37e';
  const plinthH = frac(0.07, dims.h, 0.08);
  const doorT = frac(0.02, dims.d, 0.12);
  return (
    <group>
      <B p={[0, plinthH / 2, -doorT / 2]} s={[1, 1 - plinthH, 1 - doorT]} color={body} />
      <B
        p={[0, -0.5 + plinthH / 2, -doorT / 2]}
        s={[0.96, plinthH, 0.9]}
        color={tint(color, -0.35)}
      />
      {/* two doors with a centre gap */}
      <B
        p={[-0.2505, plinthH / 2, 0.5 - doorT / 2]}
        s={[0.492, 1 - plinthH - 0.01, doorT]}
        color={door}
      />
      <B
        p={[0.2505, plinthH / 2, 0.5 - doorT / 2]}
        s={[0.492, 1 - plinthH - 0.01, doorT]}
        color={door}
      />
      {/* vertical handles beside the gap */}
      <B
        p={[-0.035, 0.05, 0.5 + 0.01]}
        s={[0.015, 0.18, 0.02]}
        color={handle}
        metalness={0.7}
        roughness={0.35}
      />
      <B
        p={[0.035, 0.05, 0.5 + 0.01]}
        s={[0.015, 0.18, 0.02]}
        color={handle}
        metalness={0.7}
        roughness={0.35}
      />
    </group>
  );
}

function Dresser({ dims, color, presetId }: ModelProps) {
  const rows = presetId === 'nightstand' ? 1 : 3;
  const body = color;
  const drawer = tint(color, 0.12);
  const handle = '#c9b37e';
  const legH = frac(0.08, dims.h, 0.14);
  const drawerT = frac(0.02, dims.d, 0.12);
  const usable = 1 - legH - 0.06;
  const rowH = usable / rows;
  return (
    <group>
      <B
        p={[0, legH / 2 + 0.01, -drawerT / 2]}
        s={[1, 1 - legH - 0.02, 1 - drawerT]}
        color={body}
      />
      {/* top overhang */}
      <B p={[0, 0.5 - 0.02, 0]} s={[1.03, 0.04, 1.02]} color={tint(color, -0.18)} />
      {/* drawer fronts + handles */}
      {Array.from({ length: rows }, (_, i) => {
        const y = -0.5 + legH + rowH * (i + 0.5);
        return (
          <group key={i}>
            <B p={[0, y, 0.5 - drawerT / 2]} s={[0.92, rowH - 0.05, drawerT]} color={drawer} />
            <B
              p={[0, y, 0.5 + 0.008]}
              s={[0.3, 0.025, 0.016]}
              color={handle}
              metalness={0.7}
              roughness={0.35}
            />
          </group>
        );
      })}
      {[-0.42, 0.42].map((x) =>
        [-0.38, 0.38].map((z) => (
          <B
            key={`${x}${z}`}
            p={[x, -0.5 + legH / 2, z]}
            s={[0.07, legH, 0.09]}
            color={tint(color, -0.4)}
          />
        )),
      )}
    </group>
  );
}

const BOOK_PALETTE = ['#8a4a3b', '#3b6a8a', '#7a7a3b', '#4a7a4b', '#6a4a7a', '#a3893b', '#5a4a3a'];

function Bookshelf({ dims, color }: ModelProps) {
  const sideT = frac(0.025, dims.w, 0.06);
  const shelfT = frac(0.025, dims.h, 0.05);
  const backT = frac(0.015, dims.d, 0.1);
  const wood = color;
  const shelves = 4;
  const innerH = 1 - 2 * shelfT;
  const gap = innerH / shelves;
  return (
    <group>
      <B p={[-0.5 + sideT / 2, 0, 0]} s={[sideT, 1, 1]} color={wood} />
      <B p={[0.5 - sideT / 2, 0, 0]} s={[sideT, 1, 1]} color={wood} />
      <B p={[0, 0.5 - shelfT / 2, 0]} s={[1, shelfT, 1]} color={wood} />
      <B p={[0, -0.5 + shelfT / 2, 0]} s={[1, shelfT, 1]} color={wood} />
      <B p={[0, 0, -0.5 + backT / 2]} s={[1, 1, backT]} color={tint(color, -0.25)} />
      {Array.from({ length: shelves - 1 }, (_, i) => (
        <B
          key={i}
          p={[0, -0.5 + shelfT + gap * (i + 1), 0]}
          s={[1 - 2 * sideT, shelfT, 0.94]}
          color={wood}
        />
      ))}
      {/* books on the lower shelves */}
      {Array.from({ length: shelves - 1 }, (_, row) =>
        Array.from({ length: 6 }, (_, i) => {
          const bw = 0.09 + ((i * 7 + row * 3) % 4) * 0.015;
          const bh = gap * (0.62 + ((i * 5 + row) % 3) * 0.1);
          const x = -0.5 + sideT + 0.06 + i * 0.13;
          if (x + bw / 2 > 0.5 - sideT) return null;
          return (
            <B
              key={`${row}-${i}`}
              p={[x, -0.5 + shelfT + gap * row + bh / 2 + shelfT / 2, -0.08]}
              s={[bw, bh, 0.6]}
              color={BOOK_PALETTE[(i + row * 2) % BOOK_PALETTE.length]!}
              roughness={0.9}
            />
          );
        }),
      )}
    </group>
  );
}

function TvUnit({ dims, color }: ModelProps) {
  const legH = frac(0.09, dims.h, 0.2);
  const doorT = frac(0.02, dims.d, 0.12);
  return (
    <group>
      <B p={[0, legH / 2, -doorT / 2]} s={[1, 1 - legH - 0.04, 1 - doorT]} color={color} />
      <B p={[0, 0.5 - 0.025, 0]} s={[1.02, 0.05, 1.01]} color={tint(color, -0.2)} />
      <B
        p={[-0.25, legH / 2, 0.5 - doorT / 2]}
        s={[0.47, 1 - legH - 0.1, doorT]}
        color={tint(color, 0.15)}
      />
      <B
        p={[0.25, legH / 2, 0.5 - doorT / 2]}
        s={[0.47, 1 - legH - 0.1, doorT]}
        color={tint(color, 0.15)}
      />
      {[-0.44, 0.44].map((x) =>
        [-0.35, 0.35].map((z) => (
          <B key={`${x}${z}`} p={[x, -0.5 + legH / 2, z]} s={[0.05, legH, 0.07]} color="#2b2b2b" />
        )),
      )}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Wall-mounted
// ─────────────────────────────────────────────────────────────────────

function WallTv({ color }: ModelProps) {
  return (
    <group>
      <B p={[0, 0, -0.15]} s={[1, 1, 0.7]} color="#14171c" roughness={0.6} />
      {/* glossy screen face */}
      <B
        p={[0, 0, 0.31]}
        s={[0.96, 0.94, 0.35]}
        color={color}
        roughness={0.15}
        metalness={0.4}
        emissive="#0b1f33"
        emissiveIntensity={0.55}
      />
    </group>
  );
}

function WallShelf({ color }: ModelProps) {
  return (
    <group>
      <B p={[0, 0.25, 0]} s={[1, 0.5, 1]} color={color} roughness={0.7} />
      {[-0.3, 0.3].map((x) => (
        <B key={x} p={[x, -0.2, -0.3]} s={[0.06, 0.6, 0.35]} color={tint(color, -0.35)} />
      ))}
    </group>
  );
}

function WallMirror({ color }: ModelProps) {
  const frameW = 0.07;
  return (
    <group>
      <B p={[0, 0, -0.1]} s={[1, 1, 0.6]} color={tint(color, -0.55)} />
      <B
        p={[0, 0, 0.15]}
        s={[1 - frameW, 1 - frameW, 0.35]}
        color="#b8cfdf"
        roughness={0.06}
        metalness={0.9}
      />
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Decor
// ─────────────────────────────────────────────────────────────────────

function Rug({ color }: ModelProps) {
  return (
    <group>
      <B p={[0, 0, 0]} s={[1, 0.9, 1]} color={color} roughness={1} castShadow={false} />
      <B
        p={[0, 0.08, 0]}
        s={[0.86, 0.9, 0.82]}
        color={tint(color, 0.2)}
        roughness={1}
        castShadow={false}
      />
      <B
        p={[0, 0.16, 0]}
        s={[0.6, 0.9, 0.5]}
        color={tint(color, -0.12)}
        roughness={1}
        castShadow={false}
      />
    </group>
  );
}

function Plant({ color }: ModelProps) {
  const foliage = tint(color, 0.12);
  const dark = tint(color, -0.18);
  return (
    <group>
      <Cyl p={[0, -0.36, 0]} rTop={0.3} rBottom={0.22} h={0.28} color="#8a5a3b" roughness={0.9} />
      <Cyl p={[0, -0.23, 0]} rTop={0.26} rBottom={0.26} h={0.03} color="#3a2b1d" roughness={1} />
      <Cyl p={[0, -0.05, 0]} rTop={0.03} rBottom={0.045} h={0.4} color="#6a4a2b" roughness={0.95} />
      <mesh position={[0, 0.28, 0]} castShadow>
        <icosahedronGeometry args={[0.28, 1]} />
        <PartMaterial color={foliage} roughness={0.95} />
      </mesh>
      <mesh position={[0.17, 0.13, 0.09]} castShadow>
        <icosahedronGeometry args={[0.19, 1]} />
        <PartMaterial color={dark} roughness={0.95} />
      </mesh>
      <mesh position={[-0.15, 0.17, -0.08]} castShadow>
        <icosahedronGeometry args={[0.17, 1]} />
        <PartMaterial color={color} roughness={0.95} />
      </mesh>
    </group>
  );
}

function Lamp({ color, presetId }: ModelProps) {
  const table = presetId === 'table-lamp';
  const shadeTop = table ? 0.3 : 0.24;
  const shadeBottom = table ? 0.42 : 0.34;
  const shadeH = table ? 0.4 : 0.24;
  const shadeY = 0.5 - shadeH / 2;
  const poleTop = shadeY;
  return (
    <group>
      <Cyl
        p={[0, -0.48, 0]}
        rTop={0.3}
        rBottom={0.34}
        h={0.04}
        color={tint(color, -0.3)}
        metalness={0.4}
        roughness={0.5}
      />
      <Cyl
        p={[0, (-0.46 + poleTop) / 2, 0]}
        rTop={0.035}
        rBottom={0.035}
        h={poleTop + 0.46}
        color={tint(color, -0.2)}
        metalness={0.5}
        roughness={0.4}
      />
      <Cyl
        p={[0, shadeY, 0]}
        rTop={shadeTop}
        rBottom={shadeBottom}
        h={shadeH}
        color={tint(color, 0.45)}
        roughness={0.9}
        emissive="#ffd9a0"
        emissiveIntensity={0.35}
      />
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Seating / living extras
// ─────────────────────────────────────────────────────────────────────

function Ottoman({ dims, color, presetId }: ModelProps) {
  const round = presetId === 'pouffe';
  const legH = frac(0.06, dims.h, 0.14);
  const body = tint(color, 0.1);
  return (
    <group>
      {round ? (
        <Cyl
          p={[0, legH / 2, 0]}
          rTop={0.48}
          rBottom={0.46}
          h={1 - legH}
          color={body}
          roughness={0.95}
          segments={24}
        />
      ) : (
        <B p={[0, legH / 2, 0]} s={[1, 1 - legH, 1]} color={body} roughness={0.95} />
      )}
      {!round &&
        [-0.4, 0.4].map((x) =>
          [-0.4, 0.4].map((z) => (
            <B
              key={`${x}${z}`}
              p={[x, -0.5 + legH / 2, z]}
              s={[0.06, legH, 0.06]}
              color="#2b2019"
            />
          )),
        )}
    </group>
  );
}

function BarStool({ dims, color }: ModelProps) {
  const seatT = frac(0.06, dims.h, 0.12);
  const seatY = 0.5 - seatT;
  const leg = tint(color, -0.25);
  return (
    <group>
      <Cyl
        p={[0, seatY, 0]}
        rTop={0.42}
        rBottom={0.42}
        h={seatT}
        color={tint(color, 0.15)}
        roughness={0.6}
      />
      <Cyl
        p={[0, 0, 0]}
        rTop={0.05}
        rBottom={0.05}
        h={2 * seatY}
        color={leg}
        metalness={0.6}
        roughness={0.4}
      />
      <Cyl
        p={[0, -0.2, 0]}
        rTop={0.34}
        rBottom={0.34}
        h={0.025}
        color={leg}
        metalness={0.6}
        roughness={0.4}
      />
      <Cyl
        p={[0, -0.48, 0]}
        rTop={0.36}
        rBottom={0.4}
        h={0.04}
        color={tint(color, -0.3)}
        roughness={0.5}
      />
    </group>
  );
}

function RoundTable({ dims, color }: ModelProps) {
  const topT = frac(0.05, dims.h, 0.12);
  const top = tint(color, 0.08);
  const leg = tint(color, -0.25);
  return (
    <group>
      <Cyl
        p={[0, 0.5 - topT / 2, 0]}
        rTop={0.5}
        rBottom={0.49}
        h={topT}
        color={top}
        roughness={0.7}
        segments={28}
      />
      <Cyl p={[0, 0, 0]} rTop={0.06} rBottom={0.08} h={1 - topT} color={leg} />
      <Cyl p={[0, -0.47, 0]} rTop={0.34} rBottom={0.38} h={0.05} color={leg} />
    </group>
  );
}

function Fireplace({ color }: ModelProps) {
  return (
    <group>
      <B p={[0, 0, -0.1]} s={[1, 1, 0.8]} color={color} roughness={0.7} />
      {/* glowing firebox recess */}
      <B
        p={[0, -0.05, 0.3]}
        s={[0.6, 0.55, 0.4]}
        color="#1a1614"
        roughness={1}
        emissive="#7a2a08"
        emissiveIntensity={0.4}
      />
      <B p={[0, 0.42, 0.12]} s={[1.1, 0.1, 0.55]} color={tint(color, -0.15)} />
    </group>
  );
}

function Lounger({ color }: ModelProps) {
  const body = tint(color, 0.1);
  const frame = tint(color, -0.3);
  return (
    <group>
      <B p={[0, -0.28, 0.05]} s={[0.9, 0.12, 0.86]} color={body} roughness={0.9} />
      {/* stepped, inclined head at −z */}
      <B p={[0, -0.13, -0.32]} s={[0.86, 0.12, 0.22]} color={body} roughness={0.9} />
      <B p={[0, 0.02, -0.42]} s={[0.86, 0.12, 0.14]} color={body} roughness={0.9} />
      {[-0.4, 0.4].map((x) =>
        [-0.42, 0.42].map((z) => (
          <B key={`${x}${z}`} p={[x, -0.42, z]} s={[0.05, 0.16, 0.05]} color={frame} />
        )),
      )}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Kitchen appliances
// ─────────────────────────────────────────────────────────────────────

function Appliance({ dims, color, presetId }: ModelProps) {
  const fridge = presetId === 'fridge';
  const doorT = frac(0.02, dims.d, 0.1);
  const handle = '#8a9099';
  return (
    <group>
      <B
        p={[0, 0, -doorT / 2]}
        s={[1, 1, 1 - doorT]}
        color={color}
        roughness={0.35}
        metalness={0.5}
      />
      <B
        p={[0, 0, 0.5 - doorT / 2]}
        s={[0.96, 0.98, doorT]}
        color={tint(color, 0.05)}
        roughness={0.3}
        metalness={0.5}
      />
      {fridge ? (
        <>
          {/* fridge/freezer split + two handles */}
          <B p={[0, -0.05, 0.5]} s={[0.98, 0.02, 0.02]} color={tint(color, -0.35)} />
          <B
            p={[-0.4, 0.22, 0.5 + 0.01]}
            s={[0.03, 0.45, 0.03]}
            color={handle}
            metalness={0.7}
            roughness={0.3}
          />
          <B
            p={[-0.4, -0.28, 0.5 + 0.01]}
            s={[0.03, 0.3, 0.03]}
            color={handle}
            metalness={0.7}
            roughness={0.3}
          />
        </>
      ) : (
        <B
          p={[-0.4, 0, 0.5 + 0.01]}
          s={[0.03, 0.6, 0.03]}
          color={handle}
          metalness={0.7}
          roughness={0.3}
        />
      )}
    </group>
  );
}

function Stove({ dims, color }: ModelProps) {
  const doorT = frac(0.02, dims.d, 0.1);
  return (
    <group>
      <B
        p={[0, -0.05, -doorT / 2]}
        s={[1, 0.9, 1 - doorT]}
        color={color}
        roughness={0.4}
        metalness={0.4}
      />
      <B p={[0, 0.46, 0]} s={[1, 0.04, 1]} color="#1c1e22" roughness={0.3} />
      {[
        [-0.22, -0.22],
        [0.22, -0.22],
        [-0.22, 0.22],
        [0.22, 0.22],
      ].map(([x, z], i) => (
        <Cyl key={i} p={[x!, 0.49, z!]} rTop={0.13} rBottom={0.13} h={0.02} color="#0d0e10" />
      ))}
      <B
        p={[0, -0.15, 0.5 - doorT / 2]}
        s={[0.86, 0.5, doorT]}
        color="#26292e"
        roughness={0.2}
        metalness={0.5}
        emissive="#150a04"
        emissiveIntensity={0.2}
      />
      <B p={[0, 0.16, 0.5]} s={[0.7, 0.05, 0.03]} color="#8a9099" metalness={0.7} roughness={0.3} />
    </group>
  );
}

function Cabinet({ dims, color, presetId }: ModelProps) {
  const island = presetId === 'kitchen-island';
  const doorT = frac(0.02, dims.d, 0.12);
  const counterH = frac(0.04, dims.h, 0.1);
  const body = tint(color, -0.05);
  const doors = dims.w > 0.8 ? 2 : 1;
  return (
    <group>
      <B p={[0, -counterH / 2, -doorT / 2]} s={[1, 1 - counterH, 1 - doorT]} color={body} />
      <B
        p={[0, 0.5 - counterH / 2, 0]}
        s={[island ? 1.04 : 1.0, counterH, island ? 1.06 : 1.02]}
        color={tint(color, island ? -0.32 : -0.15)}
        roughness={0.4}
      />
      {doors === 2 ? (
        <>
          <B
            p={[-0.25, -counterH / 2, 0.5 - doorT / 2]}
            s={[0.47, 0.86 - counterH, doorT]}
            color={tint(color, 0.08)}
          />
          <B
            p={[0.25, -counterH / 2, 0.5 - doorT / 2]}
            s={[0.47, 0.86 - counterH, doorT]}
            color={tint(color, 0.08)}
          />
          <B
            p={[-0.03, 0, 0.5 + 0.008]}
            s={[0.02, 0.12, 0.02]}
            color="#c9b37e"
            metalness={0.6}
            roughness={0.35}
          />
          <B
            p={[0.03, 0, 0.5 + 0.008]}
            s={[0.02, 0.12, 0.02]}
            color="#c9b37e"
            metalness={0.6}
            roughness={0.35}
          />
        </>
      ) : (
        <>
          <B
            p={[0, -counterH / 2, 0.5 - doorT / 2]}
            s={[0.9, 0.86 - counterH, doorT]}
            color={tint(color, 0.08)}
          />
          <B
            p={[0.34, 0, 0.5 + 0.008]}
            s={[0.02, 0.12, 0.02]}
            color="#c9b37e"
            metalness={0.6}
            roughness={0.35}
          />
        </>
      )}
    </group>
  );
}

function Microwave({ color }: ModelProps) {
  return (
    <group>
      <B p={[0, 0, 0]} s={[1, 1, 1]} color={color} roughness={0.4} metalness={0.3} />
      <B
        p={[-0.12, 0, 0.5]}
        s={[0.6, 0.8, 0.02]}
        color="#0d1015"
        roughness={0.1}
        metalness={0.4}
        emissive="#0a0d12"
        emissiveIntensity={0.2}
      />
      <B p={[0.34, 0, 0.5]} s={[0.18, 0.85, 0.02]} color={tint(color, -0.2)} />
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Bathroom
// ─────────────────────────────────────────────────────────────────────

function Toilet({ color }: ModelProps) {
  return (
    <group>
      <B p={[0, 0.08, -0.35]} s={[0.7, 0.55, 0.28]} color={color} roughness={0.3} />
      <Cyl
        p={[0, -0.14, 0.08]}
        rTop={0.3}
        rBottom={0.22}
        h={0.42}
        color={color}
        roughness={0.3}
        segments={20}
      />
      <Cyl
        p={[0, 0.1, 0.08]}
        rTop={0.33}
        rBottom={0.33}
        h={0.06}
        color={tint(color, -0.06)}
        roughness={0.3}
        segments={20}
      />
    </group>
  );
}

function BathroomSink({ color }: ModelProps) {
  return (
    <group>
      <Cyl p={[0, -0.15, 0]} rTop={0.12} rBottom={0.16} h={0.7} color={color} roughness={0.3} />
      <B p={[0, 0.4, 0.02]} s={[1, 0.2, 0.9]} color={color} roughness={0.25} />
      <B p={[0, 0.47, 0.05]} s={[0.78, 0.1, 0.66]} color={tint(color, -0.15)} roughness={0.2} />
      <Cyl
        p={[0, 0.52, -0.34]}
        rTop={0.02}
        rBottom={0.02}
        h={0.14}
        color="#9aa4ad"
        metalness={0.8}
        roughness={0.2}
      />
    </group>
  );
}

function Bathtub({ color }: ModelProps) {
  return (
    <group>
      <B p={[0, 0, 0]} s={[1, 1, 1]} color={color} roughness={0.25} />
      <B p={[0, 0.22, 0]} s={[0.86, 0.66, 0.82]} color={tint(color, -0.12)} roughness={0.2} />
      <B p={[0, 0.3, 0]} s={[0.78, 0.5, 0.74]} color={tint(color, -0.02)} roughness={0.15} />
    </group>
  );
}

function Shower({ color }: ModelProps) {
  return (
    <group>
      <B p={[0, -0.45, 0]} s={[1, 0.1, 1]} color={tint(color, -0.1)} roughness={0.4} />
      <B
        p={[0, 0.05, 0.5]}
        s={[1, 0.9, 0.02]}
        color="#bcd3e0"
        roughness={0.05}
        metalness={0.1}
        glass
      />
      <B
        p={[0.5, 0.05, 0]}
        s={[0.02, 0.9, 1]}
        color="#bcd3e0"
        roughness={0.05}
        metalness={0.1}
        glass
      />
      <Cyl
        p={[-0.35, 0.45, -0.35]}
        rTop={0.07}
        rBottom={0.07}
        h={0.03}
        color="#9aa4ad"
        metalness={0.8}
        roughness={0.2}
      />
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Outdoor & wall decor
// ─────────────────────────────────────────────────────────────────────

function Parasol({ color }: ModelProps) {
  return (
    <group>
      <Cyl
        p={[0, 0, 0]}
        rTop={0.02}
        rBottom={0.02}
        h={1}
        color="#6a5a3a"
        metalness={0.3}
        roughness={0.6}
      />
      <Cyl p={[0, -0.48, 0]} rTop={0.17} rBottom={0.2} h={0.06} color="#3a3a3e" roughness={0.6} />
      <mesh position={[0, 0.42, 0]} castShadow>
        <coneGeometry args={[0.5, 0.28, 10]} />
        <PartMaterial color={color} roughness={0.9} />
      </mesh>
    </group>
  );
}

function WallArt({ color, presetId }: ModelProps) {
  const board = presetId === 'whiteboard';
  const canvas = board ? '#f4f6f8' : color;
  const frame = board ? '#c8ccd2' : tint(color, -0.4);
  return (
    <group>
      <B p={[0, 0, -0.1]} s={[1, 1, 0.6]} color={frame} roughness={0.6} />
      <B p={[0, 0, 0.2]} s={[0.88, 0.88, 0.4]} color={canvas} roughness={board ? 0.3 : 0.8} />
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────────
//  Fallback + dispatch
// ─────────────────────────────────────────────────────────────────────

function PlainBox({ color }: { color: string }) {
  return (
    <group>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <PartMaterial color={color} />
      </mesh>
      {/* front marker so yaw stays visible on featureless boxes */}
      <B p={[0, 0.4, 0.5]} s={[0.3, 0.06, 0.02]} color="#dfe6ef" />
    </group>
  );
}

const MODEL_BY_ID: Record<string, (props: ModelProps) => JSX.Element> = {
  'sofa-3seat': Sofa,
  loveseat: Sofa,
  armchair: Sofa,
  'dining-chair': Chair,
  'desk-chair': Chair,
  'bed-king': Bed,
  'bed-double': Bed,
  'bed-single': Bed,
  'dining-table': Table,
  'coffee-table': Table,
  'side-table': Table,
  desk: Table,
  wardrobe: Wardrobe,
  cupboard: Wardrobe,
  dresser: Dresser,
  nightstand: Dresser,
  bookshelf: Bookshelf,
  'tv-unit': TvUnit,
  'tv-wall': WallTv,
  'shelf-wall': WallShelf,
  'mirror-wall': WallMirror,
  rug: Rug,
  'plant-pot': Plant,
  'floor-lamp': Lamp,
  'table-lamp': Lamp,

  // ── extended catalogue ──
  'sofa-2seat': Sofa,
  recliner: Sofa,
  ottoman: Ottoman,
  bench: Table,
  'bar-stool': BarStool,
  'bed-queen': Bed,
  crib: Bed,
  vanity: Table,
  'blanket-box': Ottoman,
  'dining-table-round': RoundTable,
  sideboard: TvUnit,
  'bar-cart': Table,
  'console-table': Table,
  fireplace: Fireplace,
  pouffe: Ottoman,
  fridge: Appliance,
  oven: Stove,
  dishwasher: Appliance,
  'kitchen-island': Cabinet,
  'base-cabinet': Cabinet,
  'wall-cabinet': Cabinet,
  microwave: Microwave,
  toilet: Toilet,
  'bathroom-sink': BathroomSink,
  bathtub: Bathtub,
  shower: Shower,
  'towel-rail': WallShelf,
  'filing-cabinet': Dresser,
  whiteboard: WallArt,
  'patio-table': Table,
  'patio-chair': Chair,
  'sun-lounger': Lounger,
  parasol: Parasol,
  planter: Ottoman,
  'wall-art': WallArt,
  'wall-clock': WallArt,
  'floor-mirror': WallMirror,
};

export function FurnitureModel({
  presetId,
  dims,
  color,
}: {
  preset: FurniturePreset | undefined;
  presetId: string;
  dims: Dims;
  /** Effective colour: per-item override → preset colour → fallback. */
  color: string;
}) {
  const Model = MODEL_BY_ID[presetId];
  const props = useMemo(() => ({ dims, color, presetId }), [dims, color, presetId]);
  if (!Model) return <PlainBox color={color} />;
  return <Model {...props} />;
}
