/**
 * Debounced autosave: every project change lands in IndexedDB within ~600 ms,
 * so a refresh mid-edit loses nothing. Also restores the last-open project
 * (and custom presets) on startup.
 */
import type { Project } from '@shared/types';
import { useScene } from '@ui/store';
import {
  getLastOpenProjectId,
  localPresetRepository,
  localProjectRepository,
  setLastOpenProjectId,
} from './local';

const DEBOUNCE_MS = 600;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

export async function saveProjectNow(project: Project): Promise<void> {
  try {
    await localProjectRepository.save(project);
    await setLastOpenProjectId(project.id);
  } catch (err) {
    console.error('autosave failed', err);
    useScene.getState().toast('error', 'Autosave failed — storage may be unavailable.');
  }
}

export function startAutosave(): void {
  if (started) return;
  started = true;
  useScene.subscribe((state, prev) => {
    if (state.project === prev.project) return;
    // Don't persist mid-gesture states; the gesture end triggers a save.
    if (state.gestureBase) return;
    if (timer) clearTimeout(timer);
    const snapshot = state.project;
    timer = setTimeout(() => {
      void saveProjectNow(snapshot);
    }, DEBOUNCE_MS);
  });
}

/** Restore last-open project + custom presets. Returns true when restored. */
export async function restoreSession(): Promise<boolean> {
  try {
    const presets = await localPresetRepository.list();
    if (presets.length > 0) useScene.getState().setCustomPresets(presets);
    const lastId = await getLastOpenProjectId();
    if (!lastId) return false;
    const project = await localProjectRepository.load(lastId);
    if (!project) return false;
    useScene.getState().loadProjectData(project);
    return true;
  } catch (err) {
    console.error('session restore failed', err);
    return false;
  }
}
