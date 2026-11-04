'use client';

import { useEffect, useState } from 'react';

export type DebouncedTask = {
  schedule: () => void;
  cancel: () => void;
};

export function createDebouncedTask(task: () => void, delayMs = 350): DebouncedTask {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    schedule: () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        task();
      }, delayMs);
    },
    cancel: () => {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

/** Keeps raw input local while delaying values used by server queries. */
export function useDebouncedValue<T>(value: T, delayMs = 350): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const task = createDebouncedTask(() => setDebouncedValue(value), delayMs);
    task.schedule();
    return task.cancel;
  }, [value, delayMs]);

  return debouncedValue;
}
