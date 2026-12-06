import { emptyProject, readProject } from './reports.mjs';

const name = 'pqc-projects:' + new URL('.', document.baseURI).pathname;
const memory = new Map();
let db;
let draft;
export let persistence = true;
try {
  db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'project' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('数据库正在被旧窗口使用'));
  });
} catch {
  persistence = false;
}
function merge(previous, incoming) {
  const records = new Map((previous?.records || []).map((r) => [r.id, r]));
  for (const r of incoming.records) {
    const old = records.get(r.id);
    if (old && JSON.stringify(old) !== JSON.stringify(r))
      throw new Error('记录编号冲突，原项目已保留。');
    records.set(r.id, r);
  }
  if (records.size > 2000) throw new Error('每个项目最多保存 2,000 条记录，请另建项目。');
  return { ...incoming, records: [...records.values()] };
}
async function changeProject(id, change) {
  if (!db) {
    const value = change(memory.get(id));
    if (value) memory.set(id, value);
    else memory.delete(id);
    return value;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite'),
      store = tx.objectStore('projects');
    let value, issue;
    const get = store.get(id);
    get.onsuccess = () => {
      try {
        value = change(get.result);
        if (value) store.put(value);
        else store.delete(id);
      } catch (e) {
        issue = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      try { localStorage.setItem(name + ':updated', crypto.randomUUID()); } catch {}
      resolve(value);
    };
    tx.onabort = () => reject(issue || tx.error || new Error('保存失败，请检查浏览器存储空间。'));
    tx.onerror = () => {};
  });
}
export async function save(input, { requireExisting = false } = {}) {
  const incoming = readProject(JSON.stringify(input));
  const saved = await changeProject(incoming.project, previous => {
    if (requireExisting && !previous && draft?.project !== incoming.project)
      throw new Error('这个项目已删除。请在当前项目重新检查。');
    return merge(previous, incoming);
  });
  if (draft?.project === saved.project) draft = undefined;
  return saved;
}
export function removeRecord(projectId, recordId) {
  return changeProject(projectId, project => project && ({
    ...project, records: project.records.filter(record => record.id !== recordId)
  }));
}
export function removeProject(snapshot) {
  const ids = new Set(snapshot.records.map(record => record.id));
  return changeProject(snapshot.project, current => {
    if (current && (current.records.length !== ids.size || current.records.some(record => !ids.has(record.id))))
      throw new Error('项目记录已变化，请核对后重新删除。');
    return null;
  });
}
export function onProjectChange(listener) {
  window.addEventListener('storage', event => {
    if (event.key === name + ':updated') listener();
  });
}
export async function allProjects() {
  if (!db) return [...memory.values()];
  return new Promise((resolve, reject) => {
    const q = db.transaction('projects').objectStore('projects').getAll();
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}
export function remember(id) {
  try {
    localStorage.setItem(name, id);
  } catch {}
}
export async function initialProject(projects) {
  let id;
  try {
    id = localStorage.getItem(name);
  } catch {}
  const list = projects || await allProjects();
  return list.find((p) => p.project === id) || list[0] || (draft ??= emptyProject());
}
