// Isolate polling batch queueing from DB/network. Reference loop is HEAD's serial dispatch.
import { performance } from 'node:perf_hooks';
import { writeFile, mkdir } from 'node:fs/promises';
import { dispatchUpdateBatch } from '../../apps/bot/dist/update-batch.js';
const results = [];
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
for (const chats of [1, 5, 10]) {
  for (const mode of ['serial_reference', 'bounded_per_chat']) {
    const samples = [];
    for (let batch = 0; batch < 30; batch++) {
      const updates = Array.from({ length: chats }, (_, i) => ({
        update_id: i,
        message: { chat: { id: i } },
      }));
      const start = performance.now();
      const handle = async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        samples.push(performance.now() - start);
      };
      if (mode === 'serial_reference') for (const u of updates) await handle(u);
      else await dispatchUpdateBatch(updates, handle);
    }
    results.push({
      mode,
      chats,
      n: samples.length,
      p50: percentile(samples, 0.5),
      p95: percentile(samples, 0.95),
      p99: percentile(samples, 0.99),
    });
  }
}
await mkdir('docs/performance/evidence', { recursive: true });
await writeFile(
  'docs/performance/evidence/telegram-queue.json',
  JSON.stringify(
    { environment: 'local synthetic 50ms handler, 30 batches, no DB/network', results },
    null,
    2,
  ) + '\n',
);
console.log(JSON.stringify(results));
