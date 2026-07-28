import { beforeEach, describe, expect, it } from 'vitest';
import { CommandHistory, makeUpdateCommand, applyCommand } from './commands';
import {
  makeAddCommand,
  makeRemoveCommand,
  makeDuplicateCommand,
  makeRoomCommand,
  activeRoom,
} from './scene';
import { makeItem, makeProject, resetTestIds, testId } from './fixtures';

beforeEach(resetTestIds);

describe('CommandHistory (defects #1 and #9 — proper command pattern)', () => {
  it('execute applies and undo restores the exact previous state', () => {
    const history = new CommandHistory();
    let project = makeProject();
    const item = makeItem();
    project = history.execute(project, makeAddCommand('add', [item]));
    expect(project.items).toHaveLength(1);
    project = history.undo(project);
    expect(project.items).toHaveLength(0);
    project = history.redo(project);
    expect(project.items).toHaveLength(1);
    expect(project.items[0]!.instanceId).toBe(item.instanceId);
  });

  it('undo of an update restores the value captured BEFORE the mutation', () => {
    const history = new CommandHistory();
    const item = makeItem({ position: { x: 1, y: 0.5, z: 1 } });
    let project = makeProject([item]);
    const cmd = makeUpdateCommand('move', project, [
      { id: item.instanceId, after: { position: { x: 3, y: 0.5, z: -2 } } },
    ])!;
    project = history.execute(project, cmd);
    expect(project.items[0]!.position.x).toBe(3);
    project = history.undo(project);
    expect(project.items[0]!.position).toEqual({ x: 1, y: 0.5, z: 1 });
  });

  it('a new command clears the redo stack', () => {
    const history = new CommandHistory();
    let project = makeProject();
    project = history.execute(project, makeAddCommand('a', [makeItem()]));
    project = history.undo(project);
    expect(history.canRedo).toBe(true);
    history.execute(project, makeAddCommand('b', [makeItem()]));
    expect(history.canRedo).toBe(false);
  });

  it('gesture coalescing: N transient moves = ONE history entry (defect #12)', () => {
    const history = new CommandHistory();
    const item = makeItem({ position: { x: 0, y: 0.5, z: 0 } });
    let project = makeProject([item]);
    // Gesture start: capture the pre-state, then mutate transiently many times.
    const before = project;
    for (let i = 1; i <= 25; i++) {
      project = {
        ...project,
        items: project.items.map((it) =>
          it.instanceId === item.instanceId
            ? { ...it, position: { x: i * 0.1, y: 0.5, z: 0 } }
            : it,
        ),
      };
    }
    // Gesture end: one command from before → now, recorded without re-applying.
    const cmd = makeUpdateCommand('drag', before, [
      { id: item.instanceId, after: { position: project.items[0]!.position } },
    ])!;
    history.record(cmd);
    expect(history.canUndo).toBe(true);
    project = history.undo(project);
    expect(project.items[0]!.position.x).toBe(0);
    expect(history.canUndo).toBe(false); // exactly one entry existed
    project = history.redo(project);
    expect(project.items[0]!.position.x).toBeCloseTo(2.5, 10);
  });

  it('caps history size without breaking undo', () => {
    const history = new CommandHistory(5);
    let project = makeProject();
    for (let i = 0; i < 10; i++)
      project = history.execute(project, makeAddCommand(`add${i}`, [makeItem()]));
    let undos = 0;
    while (history.canUndo) {
      project = history.undo(project);
      undos++;
    }
    expect(undos).toBe(5);
    expect(project.items).toHaveLength(5);
  });
});

describe('remove with stacked dependants', () => {
  it('drops dependants to the floor and undo restores the whole stack', () => {
    const desk = makeItem({
      dims: { w: 1.4, d: 0.7, h: 0.75 },
      position: { x: 0, y: 0.375, z: 0 },
    });
    const lamp = makeItem({
      dims: { w: 0.3, d: 0.3, h: 0.5 },
      position: { x: 0.2, y: 1.0, z: 0 },
      supportId: desk.instanceId,
    });
    let project = makeProject([desk, lamp]);
    const history = new CommandHistory();
    const cmd = makeRemoveCommand('delete desk', project, [desk.instanceId])!;
    project = history.execute(project, cmd);
    expect(project.items).toHaveLength(1);
    const dropped = project.items[0]!;
    expect(dropped.supportId).toBeUndefined();
    expect(dropped.position.y).toBeCloseTo(0.25, 10);
    project = history.undo(project);
    expect(project.items).toHaveLength(2);
    const restored = project.items.find((i) => i.instanceId === lamp.instanceId)!;
    expect(restored.supportId).toBe(desk.instanceId);
    expect(restored.position.y).toBeCloseTo(1.0, 10);
  });
});

describe('duplicate', () => {
  it('remaps internal support links and preserves external ones', () => {
    const desk = makeItem();
    const lamp = makeItem({ supportId: desk.instanceId });
    const project = makeProject([desk, lamp]);
    const result = makeDuplicateCommand(
      'dup',
      project,
      [desk.instanceId, lamp.instanceId],
      { x: 0.4, z: 0.4 },
      testId,
    )!;
    const next = applyCommand(project, result.command);
    expect(next.items).toHaveLength(4);
    const [deskClone, lampClone] = next.items.slice(2);
    expect(lampClone!.supportId).toBe(deskClone!.instanceId);

    const soloResult = makeDuplicateCommand(
      'dup lamp',
      project,
      [lamp.instanceId],
      { x: 0.4, z: 0.4 },
      testId,
    )!;
    const next2 = applyCommand(project, soloResult.command);
    expect(next2.items[2]!.supportId).toBe(desk.instanceId); // external link kept
  });
});

describe('room resize command', () => {
  it('rebuilds walls with stable ids and re-flushes wall-mounted items', () => {
    const tv = makeItem({
      dims: { w: 1.2, d: 0.05, h: 0.7 },
      position: { x: 0, y: 1.35, z: -1.975 },
      snapToFloor: false,
      mountWallId: 'wall-n',
      mountHeight: 1,
      rotationEuler: { x: 0, y: 0, z: 0 },
    });
    let project = makeProject([tv]); // room 6×6 → wall-n at z=-3... but fixture room is 6×6
    const history = new CommandHistory();
    project = history.execute(project, makeRoomCommand('resize', project, { depth: 8 }));
    expect(activeRoom(project).depth).toBe(8);
    expect(activeRoom(project).walls.map((w) => w.id)).toEqual([
      'wall-n',
      'wall-e',
      'wall-s',
      'wall-w',
    ]);
    const movedTv = project.items[0]!;
    expect(movedTv.position.z).toBeCloseTo(-4 + 0.025, 10); // flush against the new wall line
    project = history.undo(project);
    expect(activeRoom(project).depth).toBe(6);
  });

  it('clamps garbage room dimensions instead of NaN-ing the scene', () => {
    const project = makeProject();
    const cmd = makeRoomCommand('resize', project, { width: NaN, depth: -5 });
    const next = applyCommand(project, cmd);
    expect(activeRoom(next).width).toBe(activeRoom(project).width);
    expect(activeRoom(next).depth).toBeGreaterThanOrEqual(1);
  });
});
