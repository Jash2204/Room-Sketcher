/**
 * Service boundaries (milestone 6 seam). The app runs local-only against
 * these interfaces today; a cloud backend implements the same contracts
 * later without touching /core, /engine, or /ui.
 */
import type { CustomPreset, Project } from '@shared/types';

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  itemCount: number;
}

export interface ProjectRepository {
  list(): Promise<ProjectSummary[]>;
  load(id: string): Promise<Project | null>;
  save(project: Project): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface CustomPresetRepository {
  list(): Promise<CustomPreset[]>;
  save(preset: CustomPreset): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Pluggable auth — absent/anonymous in the offline build. */
export interface AuthService {
  currentUser(): Promise<{ id: string; email: string } | null>;
}

/** Model/thumbnail asset resolution — local files in dev, object storage in prod. */
export interface AssetStore {
  getUrl(key: string): Promise<string | null>;
}
