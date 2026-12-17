import { isCompatibilityFailureMessage } from './build-compatibility.js';

export const TRACE_STORAGE_KEY = 'nabu-rover.simulation-traces.v1';
const TRACE_LIMIT = 20;

const terminalPhases = ['passed', 'failed', 'ended', 'interrupted'];
const interruption = 'Simulation interrupted because the renderer stopped.';
const legacyIncident = /^Incident: (?:Test range boundary reached\.|Water contact damaged the rover\.|Rover descended into the hazardous cloud layer\.|(?:Rock|Tree) impact damaged the rover\.) Run failed\.$/;

export function traceOutcome(trace) {
  if (!Array.isArray(trace?.log)) return { phase: 'unknown' };
  const entry = trace.log.at(-2);
  const final = trace.log.at(-1);
  if (typeof entry?.text !== 'string' || typeof final?.text !== 'string' || !final.text.startsWith('Final conditions: ') ||
    !Number.isFinite(entry.time) || entry.time < 0 || !Number.isFinite(final.time) || entry.time !== final.time) return { phase: 'unknown' };
  const { text, time } = entry;
  const phase = text === interruption ? 'interrupted'
    : text === 'Build passed this range: 1,000 m traveled.' ? 'passed'
    : text === 'Engineer ended the simulation before qualification.' ? 'ended'
    : (entry.kind === 'result' && trace.phase === 'failed') || legacyIncident.test(text) || isCompatibilityFailureMessage(text) ? 'failed' : 'unknown';
  return { phase, text, time };
}

export function createRunTraceReporter(onRunEnded, site = {}) {
  let reported = false;
  return ({ startedAt, phase, log }) => {
    if (reported || !Number.isFinite(startedAt) || !terminalPhases.includes(phase)) return;
    if (!log.some(entry => entry.kind === 'result')) return;
    reported = true;
    onRunEnded({ ...site, startedAt, phase, log: log.map(({ time, text, kind }) => ({ time, text, ...(kind === 'result' ? { kind } : {}) })) });
  };
}

export function addRunTrace({ records, lastId }, entry) {
  const id = lastId + 1;
  return { records: latestTraces([...records, { ...entry, id }]), lastId: id };
}

export function deleteRunTrace(history, id) {
  const records = history.records.filter(record => record.id !== id);
  return records.length === history.records.length ? history : { ...history, records };
}

function latestTraces(records) {
  return records.sort((a, b) => b.startedAt - a.startedAt || b.id - a.id).slice(0, TRACE_LIMIT);
}

export function loadTraceHistory(storage) {
  try {
    storage ??= globalThis.localStorage;
    const saved = JSON.parse(storage.getItem(TRACE_STORAGE_KEY));
    const records = Array.isArray(saved) ? saved : saved?.records;
    if (!Array.isArray(records)) return { records: [], lastId: 0 };
    const ids = new Set();
    let lastId = Number.isSafeInteger(saved?.lastId) && saved.lastId > 0 ? saved.lastId : 0;
    const valid = records.filter(record => {
      if (!Number.isSafeInteger(record?.id) || record.id < 1 || ids.has(record.id) ||
        !Number.isFinite(record.startedAt) || Math.abs(record.startedAt) > 8.64e15 ||
        !Array.isArray(record.log) || !record.log.length || !record.log.every(entry =>
          Number.isFinite(entry?.time) && entry.time >= 0 && typeof entry.text === 'string')) return false;
      ids.add(record.id);
      lastId = Math.max(lastId, record.id);
      return true;
    });
    return { records: latestTraces(valid), lastId };
  } catch {
    return { records: [], lastId: 0 };
  }
}

export function saveTraceHistory(storage, { records, lastId }) {
  storage.setItem(TRACE_STORAGE_KEY, JSON.stringify({ records: latestTraces([...records]), lastId }));
}
