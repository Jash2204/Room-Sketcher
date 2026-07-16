/**
 * Global keyboard shortcuts. Never fire while typing in an input.
 */
import { useEffect } from 'react';
import { useScene } from '@ui/store';

export function useShortcuts(frameSelection: () => void) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const s = useScene.getState();
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        s.redo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'c') {
        s.copySelection();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'v') {
        s.paste();
        return;
      }
      if (ctrl && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) s.ungroupSelection();
        else s.groupSelection();
        return;
      }
      if (ctrl) return;

      switch (e.key.toLowerCase()) {
        case 't':
          s.setGizmoMode('translate');
          break;
        case 'r':
          s.setGizmoMode('rotate');
          break;
        case 's':
          s.setGizmoMode('scale');
          break;
        case 'd':
          s.duplicateSelection();
          break;
        case 'f':
          frameSelection();
          break;
        case 'l':
          s.toggleLockSelection();
          break;
        case 'delete':
        case 'backspace':
          s.removeSelection();
          break;
        case 'escape':
          if (s.ghost) s.setGhost(null);
          else if (s.gestureBase) s.cancelGesture();
          else s.clearSelection();
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [frameSelection]);
}
