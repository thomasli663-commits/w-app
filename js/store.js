// All data is kept in memory for the screens and written to IndexedDB with every change. The rows look the
// same as in the Android app's database, so that a backup from one works in the other.

/** Each table and its key. */
export const TABLES = {
  foods: "id",
  entries: "id",
  meals: "id",
  ingredients: "id",
  settings: "id",
  weights: "date",
  burned_days: "date",
  photos: "id",
  notes: "key",
};

const openDatabase = (name) =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      for (const [table, keyPath] of Object.entries(TABLES)) request.result.createObjectStore(table, { keyPath });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("The database is blocked"));
  });

const done = (transaction) =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error("Not saved"));
  });

/** onError is called if something couldn't be saved, onChange after every change. */
export async function openStore({ name = "w-app", onChange = () => {}, onError = () => {} } = {}) {
  let database = await openDatabase(name);
  const tables = {};
  const reading = database.transaction(Object.keys(TABLES));
  await Promise.all(
    Object.entries(TABLES).map(
      ([table, key]) =>
        new Promise((resolve, reject) => {
          const request = reading.objectStore(table).getAll();
          request.onsuccess = () => {
            tables[table] = new Map(request.result.map((row) => [row[key], row]));
            resolve();
          };
          request.onerror = () => reject(request.error);
        }),
    ),
  );

  // Only ever goes up, so that undoing a delete never takes the place of something newer.
  const lastIds = {};
  const countIds = () => {
    for (const table of Object.keys(TABLES)) lastIds[table] = Math.max(lastIds[table] ?? 0, ...ids(table));
  };
  const ids = (table) => (TABLES[table] === "id" ? tables[table].keys() : []);
  countIds();

  async function write(changes) {
    const transaction = database.transaction([...new Set(changes.map(({ table }) => table))], "readwrite", { durability: "strict" });
    const finished = done(transaction);
    for (const { table, action, value } of changes) transaction.objectStore(table)[action](...value);
    await finished;
  }

  let pending = null;
  let writing = Promise.resolve();
  function save(changes) {
    writing = writing.then(async () => {
      try {
        await write(changes);
      } catch {
        try {
          // iOS sometimes closes the database while the app is in the background.
          database.close();
          database = await openDatabase(name);
          await write(changes);
        } catch (error) {
          onError(error);
        }
      }
    });
  }

  function change(table, action, ...value) {
    if (pending) pending.push({ table, action, value });
    else {
      save([{ table, action, value }]);
      onChange();
    }
  }

  const store = {
    get: (table, key) => tables[table].get(key),
    all: (table) => [...tables[table].values()],
    nextId: (table) => ++lastIds[table],
    put(table, row) {
      tables[table].set(row[TABLES[table]], row);
      change(table, "put", row);
      return row;
    },
    remove(table, key) {
      tables[table].delete(key);
      change(table, "delete", key);
    },
    /** Changes that belong together are saved all at once or not at all. */
    together(action) {
      if (pending) return action();
      pending = [];
      try {
        return action();
      } finally {
        const changes = pending;
        pending = null;
        if (changes.length) save(changes);
        onChange();
      }
    },
    /** Puts these rows in the place of everything in these tables. */
    replaceAll(rows) {
      store.together(() => {
        for (const [table, list] of Object.entries(rows)) {
          tables[table].clear();
          pending.push({ table, action: "clear", value: [] });
          for (const row of list) store.put(table, row);
        }
      });
      countIds();
    },
    /** Resolves once everything is on the phone. */
    saved: () => writing,
    close: () => database.close(),
  };
  return store;
}
