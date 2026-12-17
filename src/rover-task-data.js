import { stringify } from 'yaml';
import { canTask } from '../task-permissions.js';
import { captureBuild, compatibilityFailureRule, describeBuild, exposureFailures, supportsFuel, usesThrusters } from './build-compatibility.js';
import { getPlanetLocation } from './planet-locations.js';
import { describeSunPosition, getSunPosition } from './solar-conditions.js';
import { traceOutcome } from './simulation-trace.js';

export const TASK_RECORDS_KEY = 'nabu-rover.task-records.v1';
const recordTypes = ['investigation', 'research'];

export function researchReference(id) {
  const uuid = /^research-([a-f0-9]{8})-([a-f0-9]{4})-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.exec(id);
  return uuid ? `RES-${(uuid[1] + uuid[2]).toUpperCase()}` : id;
}

export function researchReferences(text) {
  return [...new Set((text.match(/\b(?:research-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|RES-[a-f0-9]{12})(?![\w-])/gi) ?? [])
    .map(id => id.toUpperCase()))].slice(0, 6);
}

export function findResearchRecord(records, reference) {
  const matches = records.filter(record => record.intent === 'research' &&
    (record.id.toUpperCase() === reference || researchReference(record.id).toUpperCase() === reference));
  return matches.length === 1 ? matches[0] : undefined;
}

export function researchSnapshot(records, prompt) {
  const requested = new Set(researchReferences(prompt).map(reference => findResearchRecord(records, reference)).filter(Boolean));
  const recent = records.filter(record => record.intent === 'research').slice(0, 6);
  return [...requested, ...recent.filter(record => !requested.has(record))].map(({ id, intent, title, summary }, index) => ({
    id, intent, title, summary: index < requested.size ? summary : summary.slice(0, 2500),
  }));
}

export function researchTitle({ title, summary }) {
  const firstLine = (typeof title === 'string' && title.trim() ? title : summary).trim().slice(0, 1000).split(/\r?\n/, 1)[0];
  const text = firstLine.replace(/!?\[([^\[\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[\s#>*-]+|[`*~]/g, '').replace(/\s+/g, ' ').trim() || 'Research findings';
  const characters = [...text];
  if (characters.length <= 56) return text;
  const clipped = characters.slice(0, 55).join('');
  return `${clipped.replace(/\s+\S*$/, '').trim() || clipped}…`;
}

export function normalizeTaskRecords(records) {
  return (Array.isArray(records) ? records : []).filter(record =>
    recordTypes.includes(record?.intent) && typeof record.id === 'string' &&
    typeof record.summary === 'string' && record.summary.trim() && record.summary.length <= 8000 &&
    (record.intent !== 'investigation' || (record.type === 'investigation' && /^inv_[a-f0-9]{32}$/.test(record.id) &&
      /^\S[^\r\n]*$/.test(record.title ?? '') && (record.status === 'open' || (record.status === 'fixed' &&
        /^TRACE-[1-9][0-9]*$/.test(record.evidence_id ?? '') && typeof record.decision_by === 'string' &&
        Number.isFinite(Date.parse(record.verified_at)))) &&
      Array.isArray(record.affected_workflows) && record.affected_workflows.length === 1 &&
      /^[a-z]+_rover_test$/.test(record.affected_workflows[0]) &&
      Number.isFinite(Date.parse(record.current_behavior_verified_at)) && record.current_behavior_verified_at.endsWith('Z') &&
      Number.isSafeInteger(record.traceId) && record.traceId > 0 && Number.isFinite(record.traceStartedAt) &&
      record.outcome?.phase === 'failed' && typeof record.outcome.text === 'string' && Number.isFinite(record.outcome.time))));
}

export function loadTaskRecords(storage) {
  try { return normalizeTaskRecords(JSON.parse((storage ?? globalThis.localStorage).getItem(TASK_RECORDS_KEY))); }
  catch { return []; }
}

export function storeTaskResult(records, result, id, { trace, workflows = [], now = new Date() } = {}) {
  const { intent, action } = result;
  if (!recordTypes.includes(intent) || action?.resource !== (intent === 'investigation' ? 'investigations' : 'research') ||
    !canTask(intent, 'write', action.resource)) return records;
  let incident;
  if (intent === 'investigation') {
    const outcome = traceOutcome(trace);
    const workflow = workflows.find(entry => entry.planetName === trace?.planetName);
    if (outcome.phase !== 'failed' || !workflow || workflow.id !== action.workflowId ||
      trace.id !== action.traceId || trace.startedAt !== action.traceStartedAt || records.some(record =>
        record.intent === 'investigation' && record.affected_workflows?.includes(workflow.id) && record.outcome?.text === outcome.text)) return records;
    const reproduction = traceSelections(trace);
    incident = { type: 'investigation', status: 'open', title: `${workflow.planetName} rover failure — TRACE-${trace.id}`,
      affected_workflows: [workflow.id], current_behavior_verified_at: now.toISOString(),
      traceId: trace.id, traceStartedAt: trace.startedAt, outcome, ...(reproduction ? { reproduction } : {}) };
  }
  const [record] = normalizeTaskRecords([{ id, intent, summary: action.summary, ...incident }]);
  if (!record) return records;
  return [intent === 'research' ? { ...record, title: researchTitle({ ...record, title: action.title }) } : record, ...records];
}

function traceSelections(trace) {
  const log = trace?.log?.slice(0, 5) ?? [];
  const find = prefix => log.find(entry => entry.text.startsWith(prefix))?.text;
  const build = find('Installed build — ');
  const location = find('Location: ');
  const sun = find('Sun position: ');
  return build && location && sun ? { build, location, sun } : undefined;
}

export function verifyInvestigationFixes(records, workflows, traces, now = new Date()) {
  let changed = false;
  const next = records.map(record => {
    if (record.intent !== 'investigation' || record.status !== 'open') return record;
    const workflow = workflows.find(entry => record.affected_workflows.includes(entry.id));
    if (!workflow?.build) return record;
    const rule = compatibilityFailureRule(record.outcome.text);
    // A passing trace alone cannot verify a positional incident such as a collision.
    if (!rule || exposureFailures(workflow.build, [rule.hazard]).length) return record;
    const reproduction = record.reproduction ?? traceSelections(traces.find(trace =>
      trace.id === record.traceId && trace.startedAt === record.traceStartedAt && traceOutcome(trace).phase === 'failed'));
    if (!reproduction) return record;
    const location = getPlanetLocation(workflow.planetId, workflow.locationId);
    const sun = getSunPosition(workflow.sunPosition);
    const build = `Installed build — ${describeBuild(workflow.build)}.`;
    if (!location || !sun || build === reproduction.build || reproduction.location !== `Location: ${location.name}.` ||
      reproduction.sun !== `Sun position: ${describeSunPosition(sun)}. ${sun.description}`) return record;
    const passed = traces.find(trace => {
      if (trace.planetName !== workflow.planetName || trace.startedAt <= record.traceStartedAt || traceOutcome(trace).phase !== 'passed') return false;
      const inputs = traceSelections(trace);
      return inputs?.build === build && inputs.location === reproduction.location && inputs.sun === reproduction.sun;
    });
    if (!passed) return record;
    const verifiedAt = now.toISOString();
    changed = true;
    return { ...record, reproduction, status: 'fixed', evidence_id: `TRACE-${passed.id}`,
      decision_by: 'Rover regression verifier', verified_at: verifiedAt, current_behavior_verified_at: verifiedAt };
  });
  return changed ? next : records;
}

export function investigationIndex(records) {
  return stringify({ schema_version: 1, rules_file: 'nabu-agent-hmp/investigations/_investigations_rules.md',
    investigations: Object.fromEntries(records.filter(record => record.intent === 'investigation').map(record => [record.id, {
      file: `nabu-agent-hmp/investigations/${record.id}.md`, title: record.title, status: record.status,
      affected_workflows: record.affected_workflows,
    }])) });
}

export function investigationDocument(record) {
  const { id, title, status, affected_workflows, current_behavior_verified_at, traceId, outcome, summary,
    evidence_id, decision_by, verified_at } = record;
  const verification = status === 'fixed' ? { evidence_id, decision_by, verified_at } : {};
  const header = stringify({ id, status, affected_workflows, current_behavior_verified_at, ...verification });
  const fixed = status === 'fixed' ? `\n## Fix verification\n${evidence_id} passed with the updated workflow build under the original test conditions.\n` : '';
  return `---\n${header}---\n# ${title}\n\n## Expected outcome\nTravel 1,000 m without failure.\n\n## Observed outcome\nTRACE-${traceId} at ${outcome.time}s: ${outcome.text}\n\n## Findings and regression check\n${summary}\n${fixed}`;
}

export function workflowSelections(workflow) {
  return { build: workflow.build, sunPosition: workflow.sunPosition, locationId: workflow.locationId };
}

export function compatibleBuild(build, planet, sunPosition) {
  const sunHazard = getSunPosition(sunPosition)?.hazard;
  const { flight, hazards = [] } = planet.environment;
  return supportsFuel(build.engine, build.fuel) && (!flight || usesThrusters(build)) &&
    !exposureFailures(build, sunHazard ? [...hazards, sunHazard] : hazards).length;
}

export function validateWorkflowEdit(workflow, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) ||
    Object.keys(patch).some(key => !['build', 'sunPosition', 'locationId'].includes(key))) return null;
  const selections = workflowSelections(workflow);
  try {
    if (Object.hasOwn(patch, 'build')) {
      selections.build = captureBuild(patch.build);
      if (Object.keys(patch.build).length !== Object.keys(selections.build).length) return null;
    }
    if (Object.hasOwn(patch, 'sunPosition')) {
      if (!getSunPosition(patch.sunPosition)) return null;
      selections.sunPosition = patch.sunPosition;
    }
    if (Object.hasOwn(patch, 'locationId')) {
      if (!getPlanetLocation(workflow.planetId, patch.locationId)) return null;
      selections.locationId = patch.locationId;
    }
  } catch { return null; }
  return selections;
}

export function applyWorkflowTask(workflows, result) {
  const { intent, action } = result;
  if (intent !== 'assignment' || action?.resource !== 'workflows' || !canTask(intent, 'write', action.resource)) return workflows;
  const workflow = workflows.find(entry => entry.id === action.workflowId);
  if (!workflow || JSON.stringify(workflowSelections(workflow)) !== JSON.stringify(action.before)) return workflows;
  const selections = validateWorkflowEdit(workflow, action.patch);
  if (!selections || JSON.stringify(selections) === JSON.stringify(action.before)) return workflows;
  return workflows.map(entry => entry === workflow ? { ...workflow, ...selections } : entry);
}
