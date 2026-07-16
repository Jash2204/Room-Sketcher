/**
 * Project manager: list / open / rename / delete / duplicate, new blank
 * project, and new-from-template (templates go through the validated import
 * path).
 */
import { useEffect, useState } from 'react';
import type { ProjectSummary } from '@core/index';
import { getTemplates, loadTemplate } from '@catalogue/templates';
import { useScene } from '@ui/store';
import { localProjectRepository } from '@persistence/local';
import { saveProjectNow } from '@persistence/autosave';

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const currentId = useScene((s) => s.project.id);

  const refresh = async () => {
    const list = await localProjectRepository.list();
    setProjects(list);
  };
  useEffect(() => {
    let active = true;
    localProjectRepository.list().then((list) => {
      if (active) setProjects(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const open = async (id: string) => {
    const s = useScene.getState();
    // Persist the current project before switching.
    await saveProjectNow(s.project);
    const loaded = await localProjectRepository.load(id);
    if (!loaded) {
      s.toast('error', 'Could not load that project — it may be corrupt.');
      return;
    }
    s.loadProjectData(loaded);
    await saveProjectNow(loaded);
    onClose();
  };

  const createBlank = async () => {
    const s = useScene.getState();
    await saveProjectNow(s.project);
    s.newProject('Untitled Room');
    await saveProjectNow(useScene.getState().project);
    onClose();
  };

  const createFromTemplate = async (templateId: string) => {
    const s = useScene.getState();
    const template = getTemplates().find((t) => t.id === templateId);
    if (!template) return;
    const result = loadTemplate(template);
    if (!result.ok) {
      s.toast('error', `Template failed to load: ${result.error}`);
      return;
    }
    for (const w of result.warnings) s.toast('warn', w);
    await saveProjectNow(s.project);
    s.loadProjectData(result.project);
    await saveProjectNow(result.project);
    onClose();
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this project permanently?')) return;
    await localProjectRepository.remove(id);
    await refresh();
  };

  const duplicate = async (id: string) => {
    const source = await localProjectRepository.load(id);
    if (!source) return;
    const copy = {
      ...source,
      id: crypto.randomUUID(),
      name: `${source.name} (copy)`,
      updatedAt: new Date().toISOString(),
    };
    await localProjectRepository.save(copy);
    await refresh();
  };

  const rename = async (id: string) => {
    const source = await localProjectRepository.load(id);
    if (!source) return;
    const name = window.prompt('Project name', source.name);
    if (!name?.trim()) return;
    await localProjectRepository.save({ ...source, name: name.trim() });
    const s = useScene.getState();
    if (id === s.project.id) s.renameProject(name.trim());
    await refresh();
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Projects"
      >
        <div className="dialog-title">
          Projects
          <button className="mini" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="dialog-section">
          <button onClick={() => void createBlank()}>+ New blank project</button>
          {getTemplates().map((t) => (
            <button key={t.id} onClick={() => void createFromTemplate(t.id)} title={t.description}>
              + {t.name}
            </button>
          ))}
        </div>
        <div className="dialog-list">
          {projects.length === 0 ? <div className="props-empty">No saved projects yet</div> : null}
          {projects.map((p) => (
            <div key={p.id} className={`dialog-row${p.id === currentId ? ' current' : ''}`}>
              <button className="link" onClick={() => void open(p.id)} title="Open">
                {p.name}
              </button>
              <span className="dialog-meta">
                {p.itemCount} items · {new Date(p.updatedAt).toLocaleString()}
              </span>
              <button className="mini" onClick={() => void rename(p.id)} title="Rename">
                ✎
              </button>
              <button className="mini" onClick={() => void duplicate(p.id)} title="Duplicate">
                ⧉
              </button>
              <button className="mini danger" onClick={() => void remove(p.id)} title="Delete">
                🗑
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
