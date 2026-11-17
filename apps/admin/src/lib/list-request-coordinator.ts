export function createListRequestCoordinator() {
  let sequence = 0;
  let active: AbortController | null = null;

  return {
    begin(externalSignal?: AbortSignal) {
      const id = ++sequence;
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const signal = externalSignal
        ? AbortSignal.any([externalSignal, controller.signal])
        : controller.signal;
      return { id, controller, signal };
    },
    isCurrent(id: number, controller: AbortController) {
      return sequence === id && active === controller && !controller.signal.aborted;
    },
    finish(id: number, controller: AbortController) {
      if (sequence === id && active === controller) active = null;
    },
    abort() {
      active?.abort();
      active = null;
      sequence += 1;
    },
  };
}
