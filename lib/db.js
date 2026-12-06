const STORE = "meetings";
const VOICES = "voices";
let conn;

const open = () => (conn ??= new Promise((resolve, reject) => {
  const req = indexedDB.open("notedpak", 2);
  req.onupgradeneeded = () => {
    for (const name of [STORE, VOICES]) {
      if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: "id" });
    }
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
  req.onblocked = () => reject(new Error("IndexedDB blocked"));
}).catch((e) => { conn = undefined; throw e; }));

const run = (store, mode, op) => open().then((db) => new Promise((resolve, reject) => {
  const tx = db.transaction(store, mode);
  const req = op(tx.objectStore(store));
  tx.oncomplete = () => resolve(req?.result);
  tx.onerror = tx.onabort = () => reject(tx.error);
}));

export const listMeetings = () => run(STORE, "readonly", (s) => s.getAll());
export const putMeeting = (m) => run(STORE, "readwrite", (s) => s.put(m)).then(() => {});
export const deleteMeeting = (id) => run(STORE, "readwrite", (s) => s.delete(id)).then(() => {});

export const listVoices = () => run(VOICES, "readonly", (s) => s.getAll());
export const putVoices = (voices) => run(VOICES, "readwrite", (s) => { voices.forEach((v) => s.put(v)); }).then(() => {});
export const deleteVoice = (id) => run(VOICES, "readwrite", (s) => s.delete(id)).then(() => {});
