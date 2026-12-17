import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoverRun } from '../src/rover-run.js';
import { addRunTrace, createRunTraceReporter, deleteRunTrace, loadTraceHistory, saveTraceHistory, traceOutcome, TRACE_STORAGE_KEY } from '../src/simulation-trace.js';
import earth from '../planets/earth.json' with { type: 'json' };

function makeRun(options = {}) {
  return createRoverRun({ config: earth.environment, groundHeight: () => 10, pad: { x: 0, z: 0 }, ...options });
}

function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test('a started run generates exactly one trace entry with the complete timestamped log', () => {
  const sim = makeRun();
  const entries = [];
  const report = createRunTraceReporter(entry => entries.push(entry));
  report(sim.snapshot());
  sim.start();
  const { startedAt } = sim.snapshot();
  assert.ok(Number.isFinite(startedAt));
  report(sim.snapshot());
  assert.deepEqual(entries, []);

  sim.update(2);
  sim.end();
  const snapshot = sim.snapshot();
  assert.equal(snapshot.log.at(-1).kind, 'environment');
  report(snapshot);
  report(snapshot);
  assert.deepEqual(entries, [{ startedAt, phase: 'ended', log: snapshot.log.map(({ time, text, kind }) => ({ time, text, ...(kind === 'result' ? { kind } : {}) })) }]);
  assert.match(entries[0].log[0].text, /^Simulation begin/);
  assert.deepEqual(entries[0].log.at(-2), { time: 2, kind: 'result', text: 'Engineer ended the simulation before qualification.' });
  assert.equal(traceOutcome(entries[0]).phase, 'ended');
  assert.match(entries[0].log.at(-1).text, /^Final conditions/);
});

test('renderer interruption only ends a run that started and cannot overwrite a result', () => {
  const sim = makeRun();
  sim.interrupt();
  assert.equal(sim.snapshot().phase, 'ready');
  sim.start();
  sim.interrupt();
  sim.end();
  const entries = [];
  createRunTraceReporter(entry => entries.push(entry))(sim.snapshot());
  assert.equal(sim.snapshot().phase, 'failed');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].log.at(-2).text, 'Simulation interrupted because the renderer stopped.');
  assert.equal(traceOutcome(entries[0]).phase, 'interrupted');
});

test('runs are listed by start time, not the order their terminal records arrive', () => {
  let history = { records: [], lastId: 0 };
  for (const startedAt of [300, 100, 200, 300]) history = addRunTrace(history, { startedAt, log: [] });
  assert.deepEqual(history.records.map(({ id }) => id), [4, 1, 3, 2]);
});

test('trace storage retains the planet and location without dropping older records', () => {
  const sim = makeRun();
  sim.start();
  sim.end();
  const storage = memoryStorage();
  storage.setItem(TRACE_STORAGE_KEY, JSON.stringify([{ id: 1, startedAt: 1, log: [{ time: 0, text: 'Older result' }] }]));
  let history = loadTraceHistory(storage);
  const site = { planetName: 'Earth', locationName: 'Cairo, Egypt (Africa)' };
  createRunTraceReporter(entry => { history = addRunTrace(history, entry); }, site)(sim.snapshot());

  saveTraceHistory(storage, history);
  const restored = loadTraceHistory(storage).records;
  assert.deepEqual(restored, history.records);
  assert.equal(restored[0].planetName, site.planetName);
  assert.equal(restored[0].locationName, site.locationName);
  assert.equal(restored[1].planetName, undefined);
});

test('deleting traces persists and does not reuse their IDs, even when the list is emptied', () => {
  const storage = memoryStorage();
  const entry = { startedAt: 100, log: [{ time: 0, text: 'Result' }] };
  const first = addRunTrace(loadTraceHistory(storage), entry);
  const second = addRunTrace(first, { ...entry, startedAt: 200 });
  saveTraceHistory(storage, deleteRunTrace(second, 2));
  assert.deepEqual(loadTraceHistory(storage), { records: first.records, lastId: 2 });

  saveTraceHistory(storage, deleteRunTrace(loadTraceHistory(storage), 1));
  const empty = loadTraceHistory(storage);
  assert.deepEqual(empty, { records: [], lastId: 2 });
  assert.equal(addRunTrace(empty, entry).records[0].id, 3);
});

test('the trace limit still retains the latest 20 records and preserves the ID counter', () => {
  const storage = memoryStorage();
  let history = loadTraceHistory(storage);
  for (let startedAt = 1; startedAt <= 21; startedAt++) {
    history = addRunTrace(history, { startedAt, log: [{ time: 0, text: 'Result' }] });
  }
  saveTraceHistory(storage, history);
  const restored = loadTraceHistory(storage);
  assert.equal(restored.records.length, 20);
  assert.equal(restored.records.at(-1).id, 2);
  assert.equal(restored.lastId, 21);
});

