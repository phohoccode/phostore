/** A completion belongs to the drawer session in which it was started. */
export function createProductSession() {
  let generation = 0;
  return {
    invalidate: () => {
      generation += 1;
    },
    capture: () => {
      const current = generation;
      return () => current === generation;
    },
  };
}

export function createProductMutationLock() {
  const pending = new Set<string>();
  return {
    acquire: (id: string) => {
      if (pending.has(id)) return false;
      pending.add(id);
      return true;
    },
    release: (id: string) => {
      pending.delete(id);
    },
  };
}
