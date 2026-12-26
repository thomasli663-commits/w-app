// Photos that give a push when the app opens: one a day, in turn. They stay on this phone.

import { epochDay } from "./dates.js";

export function createMotivation(store, today) {
  const urls = new Map();
  let taps = 0;

  /** Oldest first, each with an address to show it. */
  const photos = () =>
    store
      .all("photos")
      .sort((a, b) => a.id - b.id)
      .map(({ id, bytes }) => {
        if (urls.get(id)?.bytes !== bytes) {
          if (urls.has(id)) URL.revokeObjectURL(urls.get(id).url);
          urls.set(id, { bytes, url: URL.createObjectURL(new Blob([bytes])) });
        }
        return { id, url: urls.get(id).url };
      });
  const inTurn = (turn) => {
    const all = photos();
    return all.length === 0 ? null : all[(epochDay(today()) + turn) % all.length];
  };

  return {
    photos,
    /** The files are copied unchanged. */
    async add(files) {
      const added = await Promise.all([...files].map((file) => file.arrayBuffer()));
      store.together(() => added.forEach((bytes) => store.put("photos", { id: store.nextId("photos"), bytes })));
    },
    delete(id) {
      const photo = store.get("photos", id);
      store.remove("photos", id);
      return () => store.put("photos", photo);
    },
    /** The photo for today, until it was closed once. */
    unseenToday: () => (store.get("notes", "photoSeen")?.date === today() ? null : inTurn(0)),
    seen: () => store.put("notes", { key: "photoSeen", date: today() }),
    /** The photo for today, and the others in turn when this is called again. */
    next: () => inTurn(taps++),
  };
}
