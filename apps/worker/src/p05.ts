import type { TestFulfillmentEngine } from '@sumistore/fulfillment';
/** Separate TEST-only worker. Foundation/live worker still registers no purchase handler. */
export function createP05TestWorker(engine: TestFulfillmentEngine) {
  let stopping = false;
  return {
    async tick() {
      const purchase = await engine.purchaseTick();
      const delivery = await engine.deliveryTick();
      return purchase || delivery;
    },
    async run(signal: AbortSignal) {
      while (!stopping && !signal.aborted) {
        const work = await this.tick();
        if (!work)
          await new Promise<void>((resolve) => {
            const done = () => {
              clearTimeout(timer);
              signal.removeEventListener('abort', done);
              resolve();
            };
            const timer = setTimeout(done, 250);
            signal.addEventListener('abort', done, { once: true });
          });
      }
    },
    stop() {
      stopping = true;
    },
  };
}
