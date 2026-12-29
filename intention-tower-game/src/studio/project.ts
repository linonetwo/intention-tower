import { checkProject } from '../api/tauriApi';
import { checkProjectFiles, projectIds, readProject, saveLocalProject, sourceMode } from '../data/levels/projects';
import type { Documents } from './documents';

export type Project = { files: Documents; revision: string };

const levelId = /^[a-z0-9_-]{1,80}$/;

function openProject(id: string): Project {
  const project = readProject(id);
  if (!project) throw new Error(`关卡不存在：${id}`);
  return project;
}

async function localRequest(id: string, method: string, data: unknown) {
  if (method === 'GET' && !id) return projectIds();
  if (!levelId.test(id)) throw new Error('无效的关卡 ID');
  if (method === 'GET') return structuredClone(openProject(id));
  if (method === 'POST') {
    const source = (data as { source: string })?.source;
    if (typeof source !== 'string' || !levelId.test(source)) throw new Error('无效的模板关卡 ID');
    if (readProject(id)) throw new Error('目标关卡已存在');
    const ref = new RegExp(`^it:level/${source}(?=/|$)`);
    const files: Documents = JSON.parse(JSON.stringify(openProject(source).files, (_, value) =>
      typeof value === 'string' ? value.replace(ref, `it:level/${id}`) : value));
    files['level.jsonld'].label = id;
    files['level.jsonld'].presentationId ??= source;
    return saveLocalProject(id, files);
  }
  if (method !== 'PUT') throw new Error('不支持的操作');

  // Keep the validated snapshot independent of edits made while the engine checks it.
  const { files, revision } = structuredClone(data as Project);
  const checkRevision = () => {
    const current = readProject(id);
    if (!current || current.revision !== revision) throw new Error('关卡已被修改，请重新加载');
    return current.files;
  };
  const current = checkRevision();
  const existing = Object.keys(current);
  const incoming = Object.keys(files);
  for (const name of existing) {
    if (!incoming.includes(name)) throw new Error(`不能删除文件：${name}`);
  }
  for (const name of incoming) {
    if (!existing.includes(name) && name !== 'scene.json' && name !== 'story.json') {
      throw new Error(`不允许新增文件：${name}`);
    }
  }
  checkProjectFiles(id, files);
  await checkProject(files);
  checkRevision();
  if (JSON.stringify(current) === JSON.stringify(files)) return { revision };
  return { revision: saveLocalProject(id, files).revision };
}

export async function request<T>(id = '', method = 'GET', data?: unknown): Promise<T> {
  if (!sourceMode) return localRequest(id, method, data) as Promise<T>;
  const res = await fetch(`/__studio${id ? `/${id}` : ''}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error);
  return result;
}

// A history entry shares all unchanged documents with the previous one.
export interface History {
  past: Documents[];
  present: Documents;
  future: Documents[];
}

export function edit(h: History, file: string, value: unknown): History {
  return { past: [...h.past.slice(-79), h.present], present: { ...h.present, [file]: value }, future: [] };
}
