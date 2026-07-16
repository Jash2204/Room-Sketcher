/**
 * Local-first persistence (IndexedDB via `idb`), implementing the /core
 * service interfaces. A cloud backend implements the same contracts later
 * (milestone 6) without touching anything above this layer.
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { CustomPreset, Project } from '@shared/types';
import { customPresetSchema, projectSchema } from '@shared/schemas';
import type { CustomPresetRepository, ProjectRepository, ProjectSummary } from '@core/index';
import { useScene } from '@ui/store';

const DB_NAME = 'roomsketcher';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('projects')) {
        database.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('presets')) {
        database.createObjectStore('presets', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('meta')) {
        database.createObjectStore('meta');
      }
    },
  });
  return dbPromise;
}

export const localProjectRepository: ProjectRepository = {
  async list(): Promise<ProjectSummary[]> {
    const all = (await (await db()).getAll('projects')) as Project[];
    return all
      .map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, itemCount: p.items.length }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async load(id: string): Promise<Project | null> {
    const raw = await (await db()).get('projects', id);
    if (!raw) return null;
    const parsed = projectSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  },
  async save(project: Project): Promise<void> {
    await (await db()).put('projects', structuredClone(project));
  },
  async remove(id: string): Promise<void> {
    await (await db()).delete('projects', id);
  },
};

export const localPresetRepository: CustomPresetRepository = {
  async list(): Promise<CustomPreset[]> {
    const all = (await (await db()).getAll('presets')) as unknown[];
    return all
      .map((raw) => customPresetSchema.safeParse(raw))
      .filter((r) => r.success)
      .map((r) => r.data as CustomPreset);
  },
  async save(preset: CustomPreset): Promise<void> {
    await (await db()).put('presets', structuredClone(preset));
  },
  async remove(id: string): Promise<void> {
    await (await db()).delete('presets', id);
  },
};

export async function setLastOpenProjectId(id: string): Promise<void> {
  await (await db()).put('meta', id, 'lastOpenProjectId');
}

export async function getLastOpenProjectId(): Promise<string | null> {
  return ((await (await db()).get('meta', 'lastOpenProjectId')) as string | undefined) ?? null;
}

export async function saveCustomPreset(preset: CustomPreset): Promise<void> {
  await localPresetRepository.save(preset);
  useScene.getState().setCustomPresets(await localPresetRepository.list());
  useScene.getState().toast('info', `Saved custom preset “${preset.name}”.`);
}

export async function deleteCustomPreset(id: string): Promise<void> {
  await localPresetRepository.remove(id);
  useScene.getState().setCustomPresets(await localPresetRepository.list());
}
