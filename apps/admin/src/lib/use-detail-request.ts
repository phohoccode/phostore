'use client';

import { useEffect, useState } from 'react';
import { createListRequestCoordinator } from './list-request-coordinator';

/** Coordinates drawer detail reads so only the latest selection may commit state. */
export function useDetailRequest() {
  const [requests] = useState(() => {
    const coordinator = createListRequestCoordinator();
    return {
      begin(externalSignal?: AbortSignal) {
        const { id, controller, signal } = coordinator.begin(externalSignal);
        return {
          signal,
          isCurrent: () => !signal.aborted && coordinator.isCurrent(id, controller),
          finish: () => coordinator.finish(id, controller),
        };
      },
      cancel() {
        coordinator.abort();
      },
    };
  });
  useEffect(() => requests.cancel, [requests]);
  return requests;
}
