/** The three tables Pitwall keeps on the device. */
export type Table = "docs" | "outbox" | "meta";

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("pitwall", 1);
    req.onupgradeneeded = () => { for (const t of ["docs", "outbox", "meta"]) req.result.createObjectStore(t); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

export async function readAll<T>(table: Table): Promise<Map<string, T>> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const out = new Map<string, T>();
    const req = db.transaction(table).objectStore(table).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(out);
      out.set(String(c.key), c.value as T);
      c.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

export interface Write { table: Table; key: string; value?: unknown }

/** Applies every write or none. A missing value deletes the key. */
export async function write(writes: Write[]): Promise<void> {
  if (!writes.length) return;
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...new Set(writes.map((w) => w.table))], "readwrite");
    for (const w of writes) {
      if (w.value === undefined) tx.objectStore(w.table).delete(w.key);
      else tx.objectStore(w.table).put(w.value, w.key);
    }
    // Commit now instead of after a round of callbacks, which a reload could interrupt.
    tx.commit();
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export async function clearAll(): Promise<void> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["docs", "outbox", "meta"], "readwrite");
    for (const t of ["docs", "outbox", "meta"]) tx.objectStore(t).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
