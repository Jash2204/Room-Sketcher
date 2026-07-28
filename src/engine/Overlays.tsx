/**
 * Clearance-zone overlays and measurement lines. Zone/violation math is /core;
 * this file only draws.
 */
import { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import {
  activeRoom,
  roomItems,
  clearanceZonesFor,
  clearanceViolations,
  itemAABB,
  formatLength,
  rectCorners,
} from '@core/index';
import { useScene } from '@ui/store';

export function ClearanceOverlays() {
  const project = useScene((s) => s.project);
  const show = useScene((s) => s.options.showClearances);
  const resolvePreset = useScene((s) => s.resolvePreset);
  const room = activeRoom(project);
  const items = useMemo(
    () => roomItems(project, project.activeRoomId),
    [project.items, project.activeRoomId], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const { zones, violated } = useMemo(() => {
    if (!show) return { zones: [], violated: new Set<string>() };
    const zones = items.flatMap((i) => clearanceZonesFor(i, resolvePreset));
    const violations = clearanceViolations(items, room, resolvePreset);
    const violated = new Set(violations.map((v) => `${v.zone.itemId}:${v.zone.kind}`));
    return { zones, violated };
  }, [show, items, room, resolvePreset]);

  if (!show) return null;
  return (
    <group>
      {zones.map((zone) => {
        const key = `${zone.itemId}:${zone.kind}`;
        const bad = violated.has(key);
        return (
          <mesh
            key={key}
            position={[zone.rect.cx, 0.005, zone.rect.cz]}
            rotation={[-Math.PI / 2, 0, zone.rect.angle]}
          >
            <planeGeometry args={[zone.rect.halfW * 2, zone.rect.halfD * 2]} />
            <meshBasicMaterial
              color={bad ? '#ef4444' : '#4ade80'}
              transparent
              opacity={bad ? 0.3 : 0.12}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/** Dimension labels + extent lines for the primary selected item. */
export function Measurements() {
  const show = useScene((s) => s.options.showMeasurements);
  const selection = useScene((s) => s.selection);
  const item = useScene((s) =>
    s.selection.length > 0
      ? s.project.items.find((i) => i.instanceId === s.selection[s.selection.length - 1])
      : undefined,
  );
  const units = useScene((s) => activeRoom(s.project).units);

  const data = useMemo(() => {
    if (!show || !item) return null;
    const box = itemAABB(item);
    const y = 0.01;
    const off = 0.18;
    return {
      wLine: [
        [box.min.x, y, box.max.z + off],
        [box.max.x, y, box.max.z + off],
      ] as [number, number, number][],
      dLine: [
        [box.max.x + off, y, box.min.z],
        [box.max.x + off, y, box.max.z],
      ] as [number, number, number][],
      hLine: [
        [box.min.x - off, box.min.y, box.min.z - off],
        [box.min.x - off, box.max.y, box.min.z - off],
      ] as [number, number, number][],
      wLabel: {
        pos: [(box.min.x + box.max.x) / 2, y, box.max.z + off + 0.12] as const,
        text: formatLength(item.dims.w, units),
      },
      dLabel: {
        pos: [box.max.x + off + 0.12, y, (box.min.z + box.max.z) / 2] as const,
        text: formatLength(item.dims.d, units),
      },
      hLabel: {
        pos: [box.min.x - off, (box.min.y + box.max.y) / 2, box.min.z - off] as const,
        text: formatLength(item.dims.h, units),
      },
    };
  }, [show, item, units]);

  if (!data || selection.length === 0) return null;
  const labelStyle: React.CSSProperties = {
    background: '#16213ecc',
    color: '#7ecaff',
    padding: '1px 5px',
    borderRadius: 3,
    fontSize: 11,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  };
  return (
    <group>
      <Line points={data.wLine} color="#7ecaff" lineWidth={1.5} />
      <Line points={data.dLine} color="#7ecaff" lineWidth={1.5} />
      <Line points={data.hLine} color="#7ecaff" lineWidth={1.5} />
      <Html position={[...data.wLabel.pos]} center style={labelStyle}>
        {data.wLabel.text}
      </Html>
      <Html position={[...data.dLabel.pos]} center style={labelStyle}>
        {data.dLabel.text}
      </Html>
      <Html position={[...data.hLabel.pos]} center style={labelStyle}>
        {data.hLabel.text}
      </Html>
    </group>
  );
}

/** Edge-snap guide lines while dragging (visual confirmation of alignment). */
export function FootprintOutline() {
  const item = useScene((s) =>
    s.gestureBase && s.selection.length === 1
      ? s.project.items.find((i) => i.instanceId === s.selection[0])
      : undefined,
  );
  const points = useMemo(() => {
    if (!item) return null;
    const corners = rectCorners({
      cx: item.position.x,
      cz: item.position.z,
      halfW: item.dims.w / 2,
      halfD: item.dims.d / 2,
      angle: item.rotationEuler.y,
    });
    const pts = corners.map((c) => [c.x, 0.006, c.z] as [number, number, number]);
    pts.push(pts[0]!);
    return pts;
  }, [item]);
  if (!points) return null;
  return <Line points={points} color="#7ecaff" lineWidth={1} transparent opacity={0.7} />;
}
