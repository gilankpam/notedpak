const STORE = "meetings";
let conn;

const open = () => (conn ??= new Promise((resolve, reject) => {
  const req = indexedDB.open("notedpak", 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
  req.onblocked = () => reject(new Error("IndexedDB blocked"));
}).catch((e) => { conn = undefined; throw e; }));

const run = (mode, op) => open().then((db) => new Promise((resolve, reject) => {
  const tx = db.transaction(STORE, mode);
  const req = op(tx.objectStore(STORE));
  tx.oncomplete = () => resolve(req.result);
  tx.onerror = tx.onabort = () => reject(tx.error);
}));

export const listMeetings = () => run("readonly", (s) => s.getAll());
export const putMeeting = (m) => run("readwrite", (s) => s.put(m)).then(() => {});
export const deleteMeeting = (id) => run("readwrite", (s) => s.delete(id)).then(() => {});
