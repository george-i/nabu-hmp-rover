import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from 'yaml';
import { runRoverTask } from '../rover-tasks.js';
import { defaultBuild } from '../src/build-compatibility.js';
import { getPlanetLocation, getPlanetLocations } from '../src/planet-locations.js';
import { applyWorkflowTask, investigationDocument, investigationIndex, loadTaskRecords, researchReference, researchSnapshot,
  researchTitle, storeTaskResult, verifyInvestigationFixes } from '../src/rover-task-data.js';
import { createRoverRun } from '../src/rover-run.js';
import { createRunTraceReporter } from '../src/simulation-trace.js';
import earth from '../planets/earth.json' with { type: 'json' };

const workflow = planetId => ({ id: `${planetId}_rover_test`, planetId, planetName: planetId === 'earth' ? 'Earth' : 'Jupiter', build: defaultBuild,
  sunPosition: 'high_sun', locationId: getPlanetLocations(planetId)[0].id, fuelCostUsd: 15000 });
const workflows = [workflow('jupiter'), workflow('earth')];
const reason = 'Incident: Rock impact damaged the rover. Run failed.';
const makeLog = text => [{ time: 7, text }, { time: 7, text: 'Final conditions: example.' }];
const trace = { id: 12, startedAt: 34567, planetName: 'Earth', log: makeLog(reason) };
const id = `inv_${'a'.repeat(32)}`;
const now = new Date('2026-12-17T10:00:00Z');
const failure = { intent: 'investigation', action: { resource: 'investigations', traceId: trace.id, traceStartedAt: trace.startedAt,
  workflowId: 'earth_rover_test', summary: 'Repeat the route without hitting a rock.' } };
const existing = storeTaskResult([], failure, id, { trace, workflows, now });
const snapshot = { workflows, traces: [trace, { ...trace, id: 13 }], records: existing };

test('a saved workflow correction closes the investigation only after a matching passing rerun', () => {
  const original = { ...workflow('earth'), sunPosition: 'below_horizon' };
  const corrected = { ...original, build: { ...original.build, sensor: 'terrain_radar' } };
  const runTrace = (configuration, traceId) => {
    const location = getPlanetLocation('earth', configuration.locationId);
    const sim = createRoverRun({ config: earth.environment, groundHeight: () => 10, pad: { x: 0, z: 0 },
      build: configuration.build, sunPosition: configuration.sunPosition, location });
    sim.start();
    sim.setControls({ throttle: 1 });
    for (let i = 0; i < 650; i++) sim.update(0.1);
    let trace;
    createRunTraceReporter(entry => { trace = { ...entry, id: traceId, startedAt: traceId * 1000 }; }, { planetName: 'Earth' })(sim.snapshot());
    return trace;
  };
  const failed = runTrace(original, 12);
  const passed = runTrace(corrected, 13);
  const result = { ...failure, action: { ...failure.action, traceStartedAt: failed.startedAt } };
  const records = storeTaskResult([], result, id, { trace: failed, workflows: [original], now });
  assert.equal(records[0].status, 'open');
  assert.equal(verifyInvestigationFixes(records, [corrected], [failed], now), records);
  assert.equal(verifyInvestigationFixes(records, [original], [failed, passed], now), records);
  const differentSun = runTrace({ ...corrected, sunPosition: 'high_sun' }, 14);
  assert.equal(verifyInvestigationFixes(records, [corrected], [differentSun], now), records);
  assert.equal(verifyInvestigationFixes(records, [corrected], [{ ...passed, startedAt: failed.startedAt - 1 }], now), records);

  // The saved reproduction survives expiry of the original trace.
  const verificationTime = new Date('2026-12-17T11:00:00Z');
  const verified = verifyInvestigationFixes(records, [corrected], [passed], verificationTime);
  assert.equal(verified[0].status, 'fixed');
  assert.equal(verified[0].evidence_id, 'TRACE-13');
  assert.equal(verified[0].current_behavior_verified_at, verificationTime.toISOString());
  assert.equal(parse(investigationIndex(verified)).investigations[id].status, 'fixed');
  assert.match(investigationDocument(verified[0]), /TRACE-13 passed with the updated workflow build/);
  assert.deepEqual(loadTaskRecords({ getItem: () => JSON.stringify(verified) }), verified);
  assert.equal(verifyInvestigationFixes(verified, [corrected], [passed], verificationTime), verified);

  const legacy = records.map(({ reproduction, ...record }) => record);
  assert.equal(verifyInvestigationFixes(legacy, [corrected], [failed, passed], verificationTime)[0].status, 'fixed');
});

function run(route, respond, workspace = snapshot, message = 'Please help with a rover task.') {
  return runRoverTask({ async reply(_messages, _model, _profile, { classify, context }) {
    if (classify) {
      assert.equal(context, undefined);
      return typeof route === 'string' ? route : JSON.stringify(route);
    }
    return JSON.stringify(respond(context));
  } }, [{ role: 'user', content: message }], undefined, undefined, workspace);
}

test('assignment checks the planet catalog and stages a change to one saved workflow only', async () => {
  const result = await run({ intent: 'assignment', planetId: 'jupiter', compatibility: true }, context => {
    assert.equal(context.workflow.id, 'jupiter_rover_test');
    assert.equal(context.planet.id, 'jupiter');
    assert.equal(context.trace, undefined);
    assert.deepEqual(context.investigations, []);
    const build = context.choices.find(choice => choice.sunPosition === 'high_sun').suggestedBuild;
    assert.ok(build);
    return { reply: 'Review the flight build.', patch: { build } };
  });
  assert.equal(result.action.resource, 'workflows');
  assert.deepEqual(workflows[0].build, defaultBuild);
  const updated = applyWorkflowTask(workflows, result);
  assert.notDeepEqual(updated[0].build, defaultBuild);
  assert.equal(updated[0].build.engine, 'sealed_drive');
  assert.equal(updated[0].build.fuel, 'nuclear');
  assert.equal(updated[0].fuelCostUsd, 15000);
  assert.equal(updated[1], workflows[1]);
  assert.equal(applyWorkflowTask(updated, result), updated);
  assert.equal(applyWorkflowTask(workflows, { ...result, intent: 'research' }), workflows);
});

test('assignment rejects incompatible options and requests to modify protected fields', async () => {
  for (const patch of [{ build: { ...defaultBuild, fuel: 'gasoline' } }, { fuelCostUsd: 0 }, { locationId: 'bad-site' }]) {
    // Use a real changed component so the compatibility test is not just a no-op test.
    const result = await run({ intent: 'assignment', planetId: 'jupiter', compatibility: true }, context =>
      context ? { reply: 'Proposed.', patch } : 'No changes were made.');
    assert.equal(result.action, undefined);
  }
});

test('a mismatched pair can be saved for testing but cannot satisfy a compatibility assignment', async () => {
  const patch = { build: { ...defaultBuild, fuel: 'nuclear' } };
  const respond = context => context ? { reply: 'Proposed.', patch } : 'No changes were made.';
  const route = { intent: 'assignment', planetId: 'earth' };
  const ordinary = await run(route, respond);
  assert.deepEqual(applyWorkflowTask(workflows, ordinary)[1].build, patch.build);
  const compatibility = await run({ ...route, compatibility: true }, respond);
  assert.equal(compatibility.action, undefined);
});

test('a confirmed legacy failure produces linked HMP Markdown and an index entry', async () => {
  const result = await run({ intent: 'investigation', traceId: 12 }, context => {
    assert.equal(context.trace.id, 12);
    assert.equal(context.workflow.id, 'earth_rover_test');
    assert.equal(context.trace.outcome.phase, 'failed');
    return { reply: 'The rover struck a rock.', summary: 'Repeat the route without hitting a rock.' };
  }, { ...snapshot, records: [] });
  const saved = storeTaskResult([], result, id, { trace, workflows, now });
  assert.equal(saved[0].traceId, 12);
  assert.equal(saved[0].traceStartedAt, trace.startedAt);
  assert.deepEqual(loadTaskRecords({ getItem: () => JSON.stringify(saved) }), saved);
  const index = parse(investigationIndex(saved)).investigations[id];
  const [, frontMatter, body] = investigationDocument(saved[0]).split('---\n');
  assert.deepEqual(parse(frontMatter), { id, status: 'open', affected_workflows: ['earth_rover_test'], current_behavior_verified_at: now.toISOString() });
  assert.ok(body.startsWith(`# ${index.title}\n`));
  assert.match(body, /TRACE-12 at 7s: Incident: Rock impact/);
  assert.deepEqual(index, { file: `nabu-agent-hmp/investigations/${id}.md`, title: saved[0].title,
    status: 'open', affected_workflows: ['earth_rover_test'] });
  assert.equal(storeTaskResult(saved, result, id, { trace, workflows, now }), saved);
  assert.equal((await run({ intent: 'investigation', traceId: 100 }, context => {
    assert.deepEqual(context, { requestedTrace: 100 });
    return 'Which trace?';
  })).action, undefined);
  assert.equal((await run({ intent: 'investigation', traceId: 'latest' }, context => {
    assert.equal(context.trace.id, 13);
    assert.equal(context.matching.id, id);
    return 'Existing investigation.';
  })).action, undefined);
});

test('a polite TRACE-6 question reads that trace and its actual outcome without model routing', async () => {
  const messages = [{ role: 'user', content: 'Can you tell me why TRACE-6 failed?' }];
  for (const [phase, text] of [['failed', reason], ['passed', 'Build passed this range: 1,000 m traveled.']]) {
    const selected = { ...trace, id: 6, log: makeLog(text) };
    const reply = phase === 'failed' ? 'TRACE-6 failed because it struck a rock.' : 'TRACE-6 passed; it did not fail.';
    const result = await runRoverTask({ async reply(_messages, _model, _profile, { classify, context, instruction }) {
      assert.equal(classify, undefined);
      assert.equal(context.trace.id, 6);
      assert.deepEqual(context.trace.outcome, { phase, text, time: 7 });
      assert.match(instruction, /bundled Rover documentation/);
      return phase === 'failed' ? JSON.stringify({ reply, summary: 'The result records a rock strike.' }) : reply;
    } }, messages, undefined, undefined, { ...snapshot, traces: [trace, selected], records: [] });
    assert.equal(result.intent, 'investigation');
    assert.equal(result.reply, reply);
    assert.equal(result.action?.traceId, phase === 'failed' ? 6 : undefined);
  }
});

test('the trace ID in the current request wins over a model-inferred ID', async () => {
  const messages = [{ role: 'user', content: 'De ce a eșuat TRACE-6?' }];
  const result = await runRoverTask({ async reply(_messages, _model, _profile, { classify, context }) {
    if (classify) return '{"intent":"investigation","traceId":"TRACE-12"}';
    assert.equal(context.trace.id, 6);
    return 'TRACE-6 a eșuat după impact.';
  } }, messages, undefined, undefined, { traces: [trace, { ...trace, id: 6 }] });
  assert.equal(result.intent, 'investigation');
  assert.equal(result.action, undefined); // No saved workflow, but still answered from the trace.
});

test('passed, ended, interrupted and unknown runs cannot create investigations, even if the model returns findings', async () => {
  for (const [phase, text] of [['passed', 'Build passed this range: 1,000 m traveled.'],
    ['ended', 'Engineer ended the simulation before qualification.'], ['interrupted', 'Simulation interrupted because the renderer stopped.'],
    ['unknown', 'Unknown outcome.']]) {
    const notFailed = { ...trace, log: makeLog(text) };
    const result = await run({ intent: 'investigation', traceId: 12 }, context => {
      assert.equal(context.trace.outcome.phase, phase);
      return { summary: 'The model attempted to save a finding.' };
    }, { ...snapshot, traces: [notFailed] });
    assert.equal(result.action, undefined);
    assert.deepEqual(storeTaskResult([], failure, id, { trace: notFailed, workflows, now }), []);
  }
  assert.deepEqual(loadTaskRecords({ getItem: () => JSON.stringify([{ intent: 'investigation', id: 'old', summary: 'Unverified finding.', traceId: 12 }]) }), []);
});

test('future assignments receive the ordered workflow and only its linked failure penalties', async () => {
  await run({ intent: 'assignment', planetId: 'earth' }, context => {
    assert.equal(context.workflow.steps[0], 'select_planet');
    assert.equal(context.workflow.steps.at(-1), 'verify_result');
    assert.deepEqual(context.investigations.map(record => record.id), [id]);
    return { reply: 'Use the existing test procedure.', patch: null };
  });
});

test('research writes only its findings; discovery and invalid routes remain read-only', async () => {
  const answer = context => {
    assert.equal(context.workflows.length, 2);
    assert.equal(context.investigations.length, 1);
    assert.equal(context.traces, undefined);
    return { reply: 'Comparison complete.', summary: 'Findings.', patch: { sunPosition: 'low_sun' } };
  };
  const result = await run({ intent: 'research' }, answer);
  assert.deepEqual(result.action, { resource: 'research', summary: 'Findings.' });
  assert.equal(storeTaskResult([], result, 'research-1').length, 1);
  assert.equal(applyWorkflowTask(workflows, result), workflows);
  for (const route of [{ intent: 'discover' }, { intent: 'constructor' }, 'malformed route']) {
    const result = await run(route, answer);
    assert.equal(result.action, undefined);
    assert.deepEqual(storeTaskResult([], result, 'denied'), []);
  }
});

test('explicit Neptune thruster research saves a rules-based finding even when the model asks for a trace', async () => {
  const prompt = 'This task is to research what happens if on neptune_rover_test workflow I use "thrusters" (not stabilized ones) for motion.';
  for (const engine of ['sealed_drive', 'brushless_motor']) {
    const savedBuild = { hull: 'ceramic_hull', engine, fuel: 'nuclear', sensor: 'hardened_radar', motion: 'stabilized_thrusters' };
    const saved = [{ ...workflow('neptune'), planetName: 'Neptune', build: savedBuild }, workflows[1]];
    const result = await run({ intent: 'research', planetId: 'earth' }, context => {
      assert.deepEqual(context.workflows.map(entry => entry.id), ['neptune_rover_test']);
      assert.equal(context.scenario.proposedBuild.motion, 'thrusters');
      const [failure] = context.scenario.addedExposures;
      assert.equal(failure.hazardId, 'severe_turbulence');
      assert.equal(failure.exposureSeconds, 5);
      return { reply: 'I would need a trace.', summary: null };
    }, { workflows: saved }, prompt);
    assert.match(result.reply, /5 simulated seconds/);
    assert.match(result.reply, /not a recorded run/);
    if (engine === 'brushless_motor') assert.match(result.reply, /Startup fails before the rover moves/);
    assert.equal(result.action.resource, 'research');
    const records = storeTaskResult([], result, `research-${engine}`);
    assert.equal(records.length, 1);
    assert.deepEqual(loadTaskRecords({ getItem: () => JSON.stringify(records) }), records);
    assert.equal(applyWorkflowTask(saved, result), saved);
    assert.deepEqual(saved[0].build, savedBuild);
  }
});

test('research that still needs a clarification does not create an empty record', async () => {
  const result = await run({ intent: 'research' }, () => ({ reply: 'Which build?', summary: null }));
  assert.equal(result.reply, 'Which build?');
  assert.equal(result.action, undefined);
});

test('research lookup retrieves an older saved record by ID without creating anything', async () => {
  const id = 'research-12345678-abcd-4123-8123-123456789abc';
  const reference = researchReference(id);
  assert.equal(reference, 'RES-12345678ABCD');
  const older = { intent: 'research', id, summary: `## Neptune thrusters\n\n${'evidence '.repeat(400)}last finding` };
  const recent = Array.from({ length: 7 }, (_, index) => ({ intent: 'research', id: `recent-${index}`, summary: 'Recent finding.' }));
  const saved = loadTaskRecords({ getItem: () => JSON.stringify([...recent, older]) });
  assert.equal(researchSnapshot(saved, 'General question').some(record => record.id === id), false);
  const missing = 'RES-000000000000';
  const prompt = `Summarize ${reference.toLowerCase()} and ${missing}.`;
  const result = await runRoverTask({ async reply(_messages, _model, _profile, { classify, context }) {
    assert.equal(classify, undefined);
    assert.deepEqual(context, { research: [{ id: reference, title: 'Neptune thrusters', summary: older.summary }], missing: [missing] });
    return `Findings from ${reference}.`;
  } }, [{ role: 'user', content: prompt }], undefined, undefined, { records: researchSnapshot(saved, prompt) });
  assert.deepEqual(result, { intent: 'discussion', reply: `Findings from ${reference}.` });
});

test('research titles are short single lines while Markdown findings remain intact', () => {
  const summary = '# Test summary\n\n**Result:** `thrusters`';
  const result = { intent: 'research', action: { resource: 'research', title: `## ${'Neptune results '.repeat(10)}\nSecond line`, summary } };
  const [record] = storeTaskResult([], result, 'research-1');
  assert.match(record.title, /^Neptune results.*…$/);
  assert.ok([...record.title].length <= 56);
  assert.equal(record.summary, summary);
  assert.equal(researchTitle({ summary }), 'Test summary');
});
