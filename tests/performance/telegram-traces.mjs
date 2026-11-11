// Read JSON-lines logs on stdin; emit only allowlisted names and numeric aggregates.
import { createInterface } from 'node:readline';
const groups = new Map();
const allowed = new Set([
  '/start',
  '/menu',
  '/products',
  '/danhmuc',
  '/orders',
  '/donhang',
  '/help',
  '/support',
  '/terms',
  '/paysupport',
  '/cancel',
  'home',
  'cats',
  'list',
  'detail',
  'qty',
  'quantity_change',
  'quantity_checkout',
  'payqr',
  'paycheck',
  'paycancel',
  'paycancelconfirm',
  'orders',
  'ordercheck',
  'orderopen',
  'refundrequest',
  'support',
  'terms',
  'help',
  'paysupport',
]);
for await (const line of createInterface({ input: process.stdin })) {
  try {
    const row = JSON.parse(line.slice(line.indexOf('{')));
    if (row.service !== 'bot' || row.event !== 'update.completed' || !allowed.has(row.interaction))
      continue;
    const rows = groups.get(row.interaction) ?? [];
    rows.push(row);
    groups.set(row.interaction, rows);
  } catch {
    /* Docker prefixes and non-JSON startup lines are not interactions. */
  }
}
const fields = [
  'visibleResponseMs',
  'ackMs',
  'durationMs',
  'queueMs',
  'dbQueryCount',
  'dbQueryTotalMs',
  'dbAcquireTotalMs',
  'telegramTotalMs',
  'supplierHttpTotalMs',
  'payosHttpTotalMs',
];
const quantiles = (values) => {
  values.sort((a, b) => a - b);
  const at = (p) => (values.length ? values[Math.ceil(values.length * p) - 1] : null);
  return {
    n: values.length,
    p50: at(0.5),
    p95: at(0.95),
    p99: values.length >= 100 ? at(0.99) : null,
  };
};
console.log(
  JSON.stringify(
    [...groups].map(([interaction, rows]) => ({
      interaction,
      n: rows.length,
      handlerErrorRate:
        rows.filter((r) => ['handler_error', 'middleware_error'].includes(r.outcome)).length /
        rows.length,
      telegramErrorRate: rows.filter((r) => r.telegramFailed > 0).length / rows.length,
      noConfirmedContent: rows.filter((r) => !Number.isFinite(r.visibleResponseMs)).length,
      ...Object.fromEntries(
        fields.map((field) => [
          field,
          quantiles(rows.map((r) => r[field]).filter(Number.isFinite)),
        ]),
      ),
    })),
    null,
    2,
  ),
);
