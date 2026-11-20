import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createQueryTelemetry,
  measureReturnedData,
  type DatabaseTelemetrySummary,
} from './query-telemetry.js';

test('returned-data measurement counts fetched rows, supports driver types and bounds nested values', () => {
  const data = [{ value: 'Tiếng Việt', blob: Buffer.alloc(128), date: new Date(), amount: 123n }];
  const measurement = measureReturnedData({ rows: data, rowCount: 999 });
  assert.equal(measurement.rows, 1);
  assert.ok(measurement.estimatedBytes > 256);
  assert.equal(measureReturnedData({ rows: [], rowCount: 1000 }).rows, 0);
  assert.equal(measureReturnedData([{ rows: data }, { rows: data }]).rows, 2);
  const large = Array.from({ length: 10000 }, () => ({ description: 'x'.repeat(10000) }));
  const estimate = measureReturnedData({ rows: large });
  assert.equal(estimate.rows, 10000);
  assert.ok(estimate.estimatedBytes > 100_000_000);
  assert.ok(Number.isSafeInteger(estimate.estimatedBytes));
  assert.doesNotThrow(() => {
    const cycle: unknown[] = [];
    cycle.push(cycle);
    measureReturnedData({ rows: cycle });
  });
});

test('telemetry aggregates outcomes once, hashes SQL, excludes params/rows and resets each window', () => {
  const summaries: DatabaseTelemetrySummary[] = [];
  const telemetry = createQueryTelemetry({
    service: 'worker',
    emit: (summary) => summaries.push(summary),
  });
  try {
    const result = measureReturnedData({ rows: [{ secret: 'PRIVATE_DELIVERY' }] });
    const done = telemetry.begin({
      text: 'SELECT $1 AS secret /* PRIVATE_SQL */',
      values: ['PRIVATE_PARAMETER'],
    });
    done(true, result);
    done(false, result);
    telemetry.begin({ text: 'SELECT $1 AS secret /* PRIVATE_SQL */' })(false, {
      rows: 0,
      estimatedBytes: 0,
    });
    telemetry.acquire(12, true, 2);
    telemetry.acquire(20, false, 4);
    telemetry.flush();
    const summary = summaries[0]!;
    assert.equal(summary.operations.length, 1);
    assert.match(summary.operations[0]!.fingerprint, /^[a-f0-9]{16}$/);
    assert.equal(summary.operations[0]!.executions, 2);
    assert.equal(summary.operations[0]!.errors, 1);
    assert.equal(summary.operations[0]!.returnedRows, 1);
    assert.equal(summary.operations[0]!.estimatedReturnedBytes, result.estimatedBytes);
    assert.deepEqual(summary.acquisition, {
      count: 2,
      errors: 1,
      elapsedMs: 32,
      maxMs: 20,
      maxWaiting: 4,
    });
    assert.doesNotMatch(JSON.stringify(summary), /PRIVATE|SELECT|values|secret/);
    telemetry.flush();
    assert.equal(summaries.length, 1);
  } finally {
    telemetry.stop();
  }
});

test('concurrent statements cannot exceed the fingerprint bound; logging failures never escape', () => {
  const summaries: DatabaseTelemetrySummary[] = [];
  const telemetry = createQueryTelemetry({
    service: 'api',
    emit: (summary) => summaries.push(summary),
  });
  try {
    const completions = Array.from({ length: 1000 }, (_, i) => telemetry.begin(`SELECT ${i}`));
    for (const done of completions) done(true, { rows: 1, estimatedBytes: 10 });
    telemetry.flush();
    const operations = summaries[0]!.operations;
    assert.equal(operations.length, 65);
    assert.equal(
      operations.reduce((total, op) => total + op.executions, 0),
      1000,
    );
    assert.equal(operations.find((op) => op.fingerprint === 'overflow')!.executions, 936);
  } finally {
    telemetry.stop();
  }
  const broken = createQueryTelemetry({
    service: 'admin',
    emit: () => {
      throw new Error('logger unavailable');
    },
  });
  broken.begin('SELECT 1')(true, { rows: 1, estimatedBytes: 3 });
  assert.doesNotThrow(() => broken.stop());
});
