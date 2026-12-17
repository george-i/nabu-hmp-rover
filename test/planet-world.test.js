import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { Scene } from 'three/webgpu';
import { buildPlanetWorld, planetTerrain } from '../src/planet-world.js';
import { createRoverRun, MAX_SPEED, PASS_DISTANCE } from '../src/rover-run.js';
import { componentGroups, defaultBuild } from '../src/build-compatibility.js';
import hazards from '../data/hazards.json' with { type: 'json' };
import rules from '../data/compatibility.json' with { type: 'json' };

const directory = new URL('../planets/', import.meta.url);
const catalog = readdirSync(directory).filter(name => name.endsWith('.json')).map(name =>
  JSON.parse(readFileSync(new URL(name, directory), 'utf8')));
const additional = catalog.filter(planet => planet.id !== 'earth');

function makeRun(config, hasThrusters, world = planetTerrain(config), overrides = {}) {
  const build = { hull: 'ceramic_hull', engine: 'sealed_drive', fuel: 'nuclear', sensor: 'hardened_radar',
    motion: hasThrusters ? 'stabilized_thrusters' : 'wheels', ...overrides };
  return createRoverRun({ config, groundHeight: world.height, pad: world.pad, build, obstacles: world.obstacles });
}

function step(run, seconds) {
  for (let i = 0; i < seconds * 60; i++) run.update(1 / 60);
}

test('all eight planets have an environment in solar-system order', () => {
  assert.deepEqual(catalog.sort((a, b) => a.order - b.order).map(planet => planet.id),
    ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
  assert.ok(catalog.every(planet => planet.environment?.name && planet.environment?.atmosphere));
});

test('compatibility rules reference valid, unique component and hazard pairs', () => {
  const ids = componentGroups.flatMap(group => group.components.map(part => part.id));
  assert.equal(new Set(ids).size, ids.length);
  const pairs = new Set();
  for (const rule of rules) {
    assert.ok(ids.includes(rule.component) && Object.hasOwn(hazards, rule.hazard));
    assert.ok(Number.isFinite(rule.exposureSeconds) && rule.exposureSeconds >= 0 && rule.exposureSeconds < 25);
    const key = `${rule.component}:${rule.hazard}`;
    assert.ok(!pairs.has(key));
    pairs.add(key);
  }
  for (const { environment } of catalog) {
    assert.ok(environment.hazards.every(hazard => Object.hasOwn(hazards, hazard)));
    if (environment.flight) assert.ok(environment.hazards.includes('no_solid_surface'));
  }
});

for (const { id, environment: config } of additional) {
  test(`${id} has a buildable scene and a clear 1 km starting route`, () => {
    const scene = new Scene();
    const resources = [];
    try {
      const world = buildPlanetWorld(scene, config, resource => {
        resources.push(resource);
        return resource;
      });
      assert.ok(scene.children.length >= 4);
      assert.equal(world.obstacles.some(obstacle => obstacle.kind === 'rock'), !config.flight);
      const run = makeRun(config, !!config.flight, world);
      run.start();
      run.setSpeed(MAX_SPEED);
      step(run, 30);
      assert.equal(run.snapshot().phase, 'passed');
      assert.equal(run.snapshot().distance, PASS_DISTANCE);
    } finally {
      for (const resource of resources.reverse()) resource.dispose();
    }
  });
}

test('giant planets require thrusters and a descent into their cloud hazard fails the run', () => {
  for (const { environment: config } of additional.filter(planet => planet.environment.flight)) {
    const wheeled = makeRun(config, false);
    wheeled.start();
    assert.equal(wheeled.snapshot().phase, 'failed');
    assert.equal(wheeled.snapshot().log.findLast(entry => entry.kind === 'result').failure.hazardId, 'no_solid_surface');
    const flight = makeRun(config, true);
    flight.start();
    for (let i = 0; i < 30; i++) flight.lift(-1);
    step(flight, 16);
    assert.equal(flight.snapshot().phase, 'failed');
    assert.match(flight.snapshot().log.findLast(entry => entry.kind === 'result').text, /hazardous cloud layer/);
  }
});

test('Venus fails the captured polymer hull after heat exposure, with evidence and no replacement advice', () => {
  const { environment: config } = additional.find(planet => planet.id === 'venus');
  const world = planetTerrain(config);
  const selection = { ...defaultBuild };
  const run = createRoverRun({ config, groundHeight: world.height, pad: world.pad, build: selection });
  selection.hull = 'ceramic_hull';
  step(run, 10);
  assert.equal(run.snapshot().phase, 'ready');
  assert.deepEqual(run.snapshot().log, []);
  run.start();
  step(run, 2);
  assert.equal(run.snapshot().phase, 'running');
  step(run, 1);
  assert.equal(run.snapshot().phase, 'failed');
  assert.equal(run.snapshot().log.find(entry => entry.kind === 'build').build.hull, 'polymer_hull');
  const result = run.snapshot().log.findLast(entry => entry.kind === 'result');
  assert.equal(result.time, 3);
  assert.equal(result.failure.componentId, 'polymer_hull');
  assert.equal(result.failure.hazardId, 'extreme_heat');
  assert.match(result.text, /Extreme heat.*Basic polymer hull.*melted/);
  assert.doesNotMatch(result.text, /ceramic|replace|install/i);
});

test('changing only the installed sensor changes the outcome on Mars', () => {
  const { environment: config } = additional.find(planet => planet.id === 'mars');
  const run = makeRun(config, false, undefined, { sensor: 'optical_camera' });
  run.start();
  step(run, 6);
  assert.equal(run.snapshot().log.findLast(entry => entry.kind === 'result').failure.hazardId, 'abrasive_dust');
  const revised = makeRun(config, false, undefined, { sensor: 'terrain_radar' });
  revised.start();
  revised.setSpeed(MAX_SPEED);
  step(revised, 30);
  assert.equal(revised.snapshot().phase, 'passed');
});

test('Mercury has vacuum telemetry and a rock impact fails the run', () => {
  const { environment: config } = additional.find(planet => planet.id === 'mercury');
  const world = planetTerrain(config);
  world.obstacles = [{ kind: 'rock', x: world.pad.x, z: world.pad.z + 7, radius: 2, bottom: 1, top: 8 }];
  const run = makeRun(config, false, world);
  run.start();
  run.setSpeed(MAX_SPEED);
  step(run, 3);
  const result = run.snapshot();
  assert.equal(result.phase, 'failed');
  assert.equal(result.pressure, 0);
  assert.equal(result.turbulence, 0);
  assert.match(result.log.findLast(entry => entry.kind === 'result').text, /Rock impact/);
});
