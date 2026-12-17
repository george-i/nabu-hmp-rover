import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBuild } from '../src/build-compatibility.js';
import { buildParts, recordPlanetWorkflow, loadSimulationWorkflows, saveSimulationWorkflows,
  WORKFLOW_STORAGE_KEY } from '../src/simulation-workflows.js';

const earth = { id: 'earth', name: 'Earth', environment: { name: 'Cedar Lake' } };
const mars = { id: 'mars', name: 'Mars', environment: { name: 'Dunes' } };

test('repeat runs reuse a stable, HMP-style workflow and a different planet gets its own', () => {
  const workflows = recordPlanetWorkflow([], earth, 'high_sun');
  const [workflow] = workflows;
  assert.equal(workflow.planetId, 'earth');
  assert.equal(workflow.id, 'earth_rover_test');
  assert.match(workflow.version, /^earth_rover_test_\d{4}(?:_\d{2}){4}$/);
  assert.deepEqual(workflow.steps, [
    'select_planet', 'select_location', 'set_sun_position', 'review_rover_components',
    'confirm_start', 'run_simulation', 'verify_result',
  ]);
  assert.match(workflow.expectedOutcome, /only to Earth/);
  assert.equal(recordPlanetWorkflow(workflows, earth, 'high_sun'), workflows);
  const updated = recordPlanetWorkflow(workflows, earth, 'low_sun');
  assert.equal(updated.length, 1);
  assert.equal(updated[0].id, workflow.id);
  assert.equal(updated[0].sunPosition, 'low_sun');
  assert.deepEqual(recordPlanetWorkflow(updated, mars, 'below_horizon').map(entry => [entry.id, entry.sunPosition]),
    [['mars_rover_test', 'below_horizon'], ['earth_rover_test', 'low_sun']]);
});

test('workflow records survive a storage round trip and malformed storage is ignored', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  assert.deepEqual(loadSimulationWorkflows(storage), []);
  const workflows = recordPlanetWorkflow([], mars, 'below_horizon', defaultBuild, 'jezero');
  saveSimulationWorkflows(storage, [...workflows, ...workflows]);
  assert.deepEqual(loadSimulationWorkflows(storage), workflows);
  storage.setItem(WORKFLOW_STORAGE_KEY, '{ malformed');
  assert.deepEqual(loadSimulationWorkflows(storage), []);
});

test('ordinary runs update location and Sun but do not replace saved components', () => {
  const selection = { ...defaultBuild };
  const workflows = recordPlanetWorkflow([], earth, 'high_sun', selection, 'lisbon');
  assert.deepEqual(workflows[0].build, defaultBuild);
  selection.sensor = 'terrain_radar';
  assert.equal(recordPlanetWorkflow(workflows, earth, 'high_sun', selection, 'lisbon'), workflows);
  const next = recordPlanetWorkflow(workflows, earth, 'low_sun', selection, 'cairo');
  assert.equal(next.length, 1);
  assert.equal(next[0].id, workflows[0].id);
  assert.equal(next[0].locationId, 'cairo');
  assert.equal(next[0].sunPosition, 'low_sun');
  assert.deepEqual(next[0].build, defaultBuild);
  assert.equal(recordPlanetWorkflow([], mars, 'high_sun', selection, 'cairo')[0].locationId, null);
});

test('existing workflows migrate prose steps to ordered IDs without changing saved selections', () => {
  const [expected] = recordPlanetWorkflow([], earth, 'low_sun', defaultBuild, 'cairo');
  let raw = JSON.stringify([{ ...expected, rangeName: 'Cedar Lake test range', steps: [
    { name: 'Select planet', description: 'Open the Cedar Lake test range test range on Earth.' },
    { name: 'Set Sun position', description: 'Choose High Sun, Low Sun, or Below the horizon.' },
  ] }]);
  const storage = { getItem: () => raw, setItem: (_key, value) => { raw = value; } };
  const [restored] = loadSimulationWorkflows(storage);
  assert.deepEqual(restored, { ...expected, rangeName: 'Cedar Lake test range' });
  assert.ok(restored.steps.every(step => /^[a-z]+(?:_[a-z]+)*$/.test(step)));
  assert.deepEqual(JSON.parse(raw), [restored]);
});

test('the library can list the last saved components for each planet after reload', () => {
  let raw = null;
  const storage = { getItem: () => raw, setItem: (_key, value) => { raw = value; } };
  const radarBuild = { ...defaultBuild, sensor: 'terrain_radar' };
  let workflows = recordPlanetWorkflow([], earth, 'high_sun', radarBuild, 'lisbon');
  workflows = recordPlanetWorkflow(workflows, mars, 'low_sun', defaultBuild);
  workflows = recordPlanetWorkflow(workflows, earth, 'high_sun', defaultBuild, 'cairo');
  saveSimulationWorkflows(storage, workflows);

  const restored = loadSimulationWorkflows(storage);
  assert.equal(restored.length, 2);
  const byPlanet = new Map(restored.map(workflow => [workflow.planetId, buildParts(workflow.build)]));
  assert.deepEqual(byPlanet.get('earth'), buildParts(radarBuild));
  assert.deepEqual(byPlanet.get('mars'), buildParts(defaultBuild));
  assert.equal(restored.find(workflow => workflow.planetId === 'earth').locationId, 'cairo');

  saveSimulationWorkflows(storage, restored.filter(workflow => workflow.id !== 'earth_rover_test'));
  assert.deepEqual(loadSimulationWorkflows(storage), restored.filter(workflow => workflow.id === 'mars_rover_test'));
});

test('legacy per-run duplicates are consolidated and written back without run-specific inputs', () => {
  const legacy = { planetId: 'earth', planetName: 'Earth', rangeName: 'Cedar Lake', components: [], steps: [] };
  let raw = JSON.stringify([
    { ...legacy, id: 'old-1', simulationTime: '09:00' },
    { ...legacy, id: 'old-2', simulationTime: '17:30' },
  ]);
  const storage = { getItem: () => raw, setItem: (_key, value) => { raw = value; } };
  const workflows = loadSimulationWorkflows(storage);
  assert.deepEqual(workflows, recordPlanetWorkflow([], earth, null));
  assert.equal(workflows[0].build, null);
  assert.equal(workflows[0].locationId, null);
  assert.deepEqual(recordPlanetWorkflow(workflows, earth, 'high_sun', defaultBuild, 'lisbon')[0].build, defaultBuild);
  assert.deepEqual(JSON.parse(raw), workflows);
});

