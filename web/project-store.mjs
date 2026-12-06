import { emptyProject, readProject } from './reports.mjs';

const name = 'pqc-projects:' + new URL('.', document.baseURI).pathname;
const memory = new Map();
let db;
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
export async function save(incoming) {
  incoming = readProject(JSON.stringify(incoming));
  if (!db) {
    const value = merge(memory.get(incoming.project), incoming);
    memory.set(value.project, value);
    return value;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite'),
      store = tx.objectStore('projects');
    let value, issue;
    const get = store.get(incoming.project);
    get.onsuccess = () => {
      try {
        value = merge(get.result, incoming);
        store.put(value);
      } catch (e) {
        issue = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(issue || tx.error || new Error('保存失败，请检查浏览器存储空间。'));
    tx.onerror = () => {};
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
export async function initialProject() {
  let id;
  try {
    id = localStorage.getItem(name);
  } catch {}
  const list = await allProjects();
  return list.find((p) => p.project === id) || list[0] || save(emptyProject());
}
