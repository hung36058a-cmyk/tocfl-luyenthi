// Minimal promise wrapper over IndexedDB. No external deps; browser-only (never imported by node scripts/tests).

export type StoreName = "sessions" | "responses" | "snapshots" | "reviewCards";

const DB_NAME = "tocfl-cat";
const DB_VERSION = 2;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      // v1 bug: reviewCards was created with keyPath "id" while its rows are keyed by itemId.
      // Drop and recreate it; syncCards() regenerates cards from the responses store.
      if (db.objectStoreNames.contains("reviewCards")) db.deleteObjectStore("reviewCards");
      if (!db.objectStoreNames.contains("sessions")) db.createObjectStore("sessions", { keyPath: "id" });
      if (!db.objectStoreNames.contains("responses")) db.createObjectStore("responses", { keyPath: "id", autoIncrement: true });
      if (!db.objectStoreNames.contains("snapshots")) db.createObjectStore("snapshots", { keyPath: "id", autoIncrement: true });
      if (!db.objectStoreNames.contains("reviewCards")) db.createObjectStore("reviewCards", { keyPath: "itemId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    request.onblocked = () => reject(new Error("IndexedDB open blocked"));
  });
  return dbPromise;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | IDBRequest<T>[]): Promise<T | T[]> {
  return open().then(
    (db) =>
      new Promise<T | T[]>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        const reqs = run(s);
        const all = Array.isArray(reqs) ? reqs : [reqs];
        let done = 0;
        let failed = false;
        for (const req of all) {
          req.onsuccess = () => {
            done += 1;
            if (done === all.length) resolve(Array.isArray(reqs) ? all.map((r) => r.result as T) : all[0].result as T);
          };
          req.onerror = () => {
            if (failed) return;
            failed = true;
            reject(req.error ?? new Error("IndexedDB request failed"));
          };
        }
      }),
  );
}

export const idb = {
  async get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
    const result = await tx<T>(store, "readonly", (s) => s.get(key));
    return result as T | undefined;
  },
  async put(store: StoreName, value: unknown, key?: IDBValidKey): Promise<void> {
    await tx(store, "readwrite", (s) => s.put(value, key));
  },
  async del(store: StoreName, key: IDBValidKey): Promise<void> {
    await tx(store, "readwrite", (s) => s.delete(key));
  },
  async all<T>(store: StoreName): Promise<T[]> {
    const result = await tx<T[]>(store, "readonly", (s) => s.getAll());
    return (Array.isArray(result) ? result : []) as T[];
  },
  async clear(store: StoreName): Promise<void> {
    await tx(store, "readwrite", (s) => s.clear());
  },
};
