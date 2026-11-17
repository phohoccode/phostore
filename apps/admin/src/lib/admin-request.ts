export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

/** Keeps the newest async result authoritative when a view changes quickly. */
export function createRequestFence() {
  let sequence = 0;
  return {
    next: () => ++sequence,
    isCurrent: (id: number) => id === sequence,
  };
}
