import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, Scene, Vector3 } from 'three/webgpu';
import { createAmbientParticles } from '../src/particles.js';
import { createWeather } from '../src/weather.js';
import { licensePlateText } from '../src/heavy-rover.js';
import { buildPlanetWorld, planetTerrain } from '../src/planet-world.js';
import { addNightSky } from '../src/night-sky.js';
import { getSunPosition } from '../src/solar-conditions.js';
import { createRoverRun, MAX_SPEED, PASS_DISTANCE } from '../src/rover-run.js';
import { componentGroups, defaultBuild } from '../src/build-compatibility.js';
import hazards from '../data/hazards.json' with { type: 'json' };
import rules from '../data/compatibility.json' with { type: 'json' };
import { planObstacles } from '../src/obstacles.js';
import { coinSlots } from '../src/coins.js';
import { createNpcFleet } from '../src/npc-rovers.js';
import { earthTerrain } from '../src/earth.js';
import { applyEarthGeography, earthSiteIds } from '../src/earth-geography.js';

test('each Earth location has its own terrain and a clear starting pad', () => {
  const earth = JSON.parse(readFileSync(new URL('../planets/earth.json', import.meta.url), 'utf8')).environment;
  const profiles = earthSiteIds().map(id => {
    const config = applyEarthGeography(earth, id);
    const { height, pad } = earthTerrain(config);
    assert.equal(height(pad.x, pad.z), pad.y, `${id} pad is level`);
    const samples = [];
    for (let x = -1200; x <= 1200; x += 120) for (let z = -1200; z <= 1200; z += 120) samples.push(height(x, z));
    return { id, signature: samples.map(value => value.toFixed(1)).join(), wet: Math.min(...samples) < config.waterLevel, max: Math.max(...samples) };
  });
  assert.equal(new Set(profiles.map(profile => profile.signature)).size, profiles.length);
  const byId = Object.fromEntries(profiles.map(profile => [profile.id, profile]));
  assert.ok(byId.cairo.wet && byId.tokyo.wet && byId.hobart.wet && byId.quito.wet, 'every site holds water');
  for (const id of earthSiteIds()) {
    const g = applyEarthGeography(earth, id);
    assert.ok(g.geography.rivers.length && g.geography.lakes.length && g.geography.peaks.length, `${id} has river, lake and mountain`);
    assert.ok(g.animals.ground.count > 0 && g.animals.birds.count > 0, `${id} has animals`);
  }
  assert.ok(byId.quito.max > byId.tokyo.max + 10, 'Quito sits among mountains');
});
test('NPC rovers drive toward coins on every planet, and crashed rovers stay stopped', () => {
  for (const { id, environment: config } of catalog) {
    const terrain = id === 'earth' ? earthTerrain(config) : planetTerrain(config);
    const obstacles = planObstacles({ config, pad: terrain.pad, height: terrain.height, id }).flatMap(item => item.colliders);
    const fleet = createNpcFleet({ config, pad: terrain.pad, groundHeight: terrain.height, obstacles });
    assert.ok(fleet.npcs.length >= 2, `${id} spawned ${fleet.npcs.length} NPCs`);
    let coins = coinSlots({ config, pad: terrain.pad, groundHeight: terrain.height });
    const player = { x: terrain.pad.x, z: terrain.pad.z, altitude: terrain.height(terrain.pad.x, terrain.pad.z) };
    let collected = 0;
    fleet.start();
    for (let step = 0; step < 60 * 90; step++) {
      for (const event of fleet.update(1 / 60, player, coins)) {
        if (event.type === 'coin') { collected++; coins = coins.filter(slot => slot !== event.slot); }
      }
    }
    assert.ok(collected > 0, `${id} NPCs collected no coins`);
    const stopped = fleet.npcs.filter(npc => npc.state !== 'driving').map(npc => [npc.x, npc.z]);
    fleet.update(1, player, coins);
    assert.deepEqual(fleet.npcs.filter(npc => npc.state !== 'driving').map(npc => [npc.x, npc.z]).slice(0, stopped.length), stopped);
  }
});

test('two NPC rovers that collide both stop, and ramming one ends the player run', () => {
  const config = additional[0].environment;
  const terrain = planetTerrain(config);
  const fleet = createNpcFleet({ config, pad: terrain.pad, groundHeight: terrain.height, obstacles: [] });
  const [a, b] = fleet.npcs;
  Object.assign(a, { x: 0, z: 0, heading: Math.PI / 2, speed: 10, skill: 0 });
  Object.assign(b, { x: 2, z: 0, heading: -Math.PI / 2, speed: 10, skill: 0 });
  fleet.start();
  const events = fleet.update(1 / 60, null, []);
  assert.deepEqual([a.state, b.state], ['crashed', 'crashed']);
  assert.equal(events.filter(event => event.type === 'crash').length, 2);
  const player = { x: a.x, z: a.z, altitude: a.altitude };
  assert.ok(fleet.update(1 / 60, player, []).some(event => event.type === 'player-collision'));
});

const directory = new URL('../planets/', import.meta.url);
const catalog = readdirSync(directory).filter(name => name.endsWith('.json')).map(name =>
  JSON.parse(readFileSync(new URL(name, directory), 'utf8')));
const additional = catalog.filter(planet => planet.id !== 'earth');

test('every planet gets physical obstacles that keep the start, coins and finish gate clear', () => {
  for (const { id, environment: config } of catalog) {
    const terrain = id === 'earth' ? earthTerrain(config) : planetTerrain(config);
    const plan = planObstacles({ config, pad: terrain.pad, height: terrain.height, id });
    assert.ok(plan.length >= 20, `${id} has ${plan.length} obstacles`);
    for (const { colliders, reach } of plan) {
      for (const collider of colliders) {
        const along = collider.z - terrain.pad.z;
        assert.ok(along > 40 && along < 1000 && collider.top > collider.bottom, id);
        const gate = Math.round(along / 100) * 100;
        assert.ok(Math.hypot(collider.x - terrain.pad.x, along - gate) > 5, `${id} blocks a coin or gate at ${gate}`);
      }
      assert.ok(reach > 0);
    }
  }
});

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

test('every planet defines a night sky, and moons only appear when the sun is below the horizon', () => {
  const night = getSunPosition('below_horizon');
  const day = getSunPosition('high_sun');
  for (const { id, environment: config } of catalog) {
    assert.ok(config.nightSky?.stars?.count > 0, `${id} needs night stars`);
    const count = (sunlight) => {
      const scene = new Scene();
      const resources = [];
      try {
        if (id === 'earth') addNightSky(scene, config, resource => resources.push(resource) && resource, sunlight);
        else buildPlanetWorld(scene, config, resource => resources.push(resource) && resource, sunlight);
        return scene.children.filter(child => child.isInstancedMesh || child.renderOrder === -1).length;
      } finally {
        for (const resource of resources) resource.dispose();
      }
    };
    const withBodies = count(night);
    assert.ok(withBodies >= 1 + (config.nightSky.bodies?.length ?? 0), `${id} night sky objects`);
    assert.equal(count(day) < withBodies || id === 'earth', true);
  }
});

test('every planet has ambient particles that stay in a box around the rover', () => {
  for (const { id, environment: config } of catalog) {
    const scene = new Scene();
    const resources = [];
    try {
      const particles = createAmbientParticles(scene, config, resource => resources.push(resource) && resource, getSunPosition('high_sun'));
      assert.ok(particles, `${id} needs particles`);
      particles.update(1234.5, 500, 20, -300);
      const mesh = scene.children.find(child => child.isInstancedMesh);
      const point = new Vector3();
      for (let i = 0; i < mesh.count; i++) {
        point.setFromMatrixPosition(new Matrix4().fromArray(mesh.instanceMatrix.array, i * 16));
        assert.ok(Math.abs(point.x - 500) <= 45 && Math.abs(point.z + 300) <= 45, `${id} particle ${i} escaped`);
      }
    } finally {
      for (const resource of resources) resource.dispose();
    }
  }
});

test('every planet has weather that updates without errors, including lightning and meteor events', () => {
  for (const { id, environment: config } of catalog) {
    const scene = new Scene();
    const resources = [];
    try {
      const weather = createWeather(scene, config, resource => resources.push(resource) && resource, getSunPosition('below_horizon'), () => 0);
      assert.ok(weather, `${id} needs weather`);
      for (let time = 0; time < 120; time += 0.1) weather.update(time, 100, 15, -50);
    } finally {
      for (const resource of resources) resource.dispose();
    }
  }
});

test('license plate text is the trimmed, upper-cased username limited to 14 characters', () => {
  assert.equal(licensePlateText('  ada   lovelace '), 'ADA LOVELACE');
  assert.equal(licensePlateText('Grace Brewster Hopper'), 'GRACE BREWSTER');
  assert.equal(licensePlateText(undefined), '');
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
