import type { Documents, LevelDoc } from '../../studio/documents';
import type { Project } from '../../studio/project';
import { validate } from '../../studio/validate';

export const sourceMode = import.meta.env.MODE === 'studio';
const prefix = 'intention-tower-project-v1:';
const bundled = new Map<string, Project>();
const documents = import.meta.glob<string>('../../../assets/levels/*/*.{json,jsonld}', {
  eager: true, query: '?raw', import: 'default',
});
for (const [path, raw] of Object.entries(documents)) {
  const [id, name] = path.split('/').slice(-2);
  const project = bundled.get(id) ?? { files: {} as Documents, revision: 'bundled' };
  project.files[name] = JSON.parse(raw);
  bundled.set(id, project);
}

export function checkProjectFiles(id: string, files: Documents) {
  const level = files?.['level.jsonld'];
  if (level?.['@id'] !== `it:level/${id}`) throw new Error(`level.jsonld 的 @id 必须为 it:level/${id}`);
  if (typeof level.label !== 'string' || typeof level.comment !== 'string'
    || !Array.isArray(level.objectives) || !level.objectives.every(value => typeof value === 'string')) {
    throw new Error('关卡名称、简介和目标必须是文本');
  }
  const errors = validate(files);
  if (errors.length) throw new Error(errors.join('\n'));
}

// A null entry reserves a damaged copy's ID without replacing its stored data.
const storage = sourceMode || typeof window === 'undefined' ? undefined : window.localStorage;
const local = new Map<string, Project | null>();
function refresh(id: string) {
  const revision = storage?.getItem(prefix + id);
  if (revision == null) local.delete(id);
  else if (local.get(id)?.revision !== revision) {
    try {
      const files = JSON.parse(revision);
      checkProjectFiles(id, files);
      local.set(id, { files, revision });
    } catch {
      local.set(id, null);
    }
  }
}

if (storage) {
  for (const key of Object.keys(storage)) {
    if (key.startsWith(prefix)) refresh(key.slice(prefix.length));
  }
  window.addEventListener('storage', ({ key }) => {
    if (key === null) local.clear();
    else if (key.startsWith(prefix)) refresh(key.slice(prefix.length));
  });
}

export function projectIds(): string[] {
  return [...new Set([...bundled.keys(), ...local.keys()])].sort();
}

export function isBundledProject(id: string): boolean {
  return bundled.has(id);
}

export function isDamagedProject(id: string): boolean {
  return local.get(id) === null;
}

export function localProject(id: string): Project | undefined {
  const project = local.get(id);
  if (project === null) throw new Error(`关卡「${id}」的本机数据已损坏，可在选关页手动移除`);
  return project;
}

export function projectFor(id: string): Project | undefined {
  return localProject(id) ?? bundled.get(id);
}

/** Always re-read storage for editor opens and optimistic concurrency checks. */
export function readProject(id: string): Project | undefined {
  refresh(id);
  return projectFor(id);
}

export function levelDocument(id: string): LevelDoc | undefined {
  return projectFor(id)?.files['level.jsonld'];
}

export function hasLocalProject(id: string): boolean {
  return local.has(id);
}

export function clearLocalProject(id: string): void {
  storage?.removeItem(prefix + id);
  local.delete(id);
}

export function saveLocalProject(id: string, files: Documents): Project {
  if (!storage) throw new Error('本机存储不可用');
  const revision = JSON.stringify(files);
  storage.setItem(prefix + id, revision);
  local.set(id, { files: JSON.parse(revision), revision });
  return { files, revision };
}
