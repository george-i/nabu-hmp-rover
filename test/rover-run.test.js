import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { earthTerrain } from '../src/earth.js';
import { createRoverRun, MAX_SPEED, PASS_DISTANCE } from '../src/rover-run.js';
import { componentGroups, defaultBuild } from '../src/build-compatibility.js';
import { getPlanetLocation, getPlanetLocations } from '../src/planet-locations.js';
import { sunPositions } from '../src/solar-conditions.js';
import { createRunTraceReporter, traceOutcome } from '../src/simulation-trace.js';

const { environment } = JSON.parse(readFileSync(new URL('../planets/earth.json', import.meta.url), 'utf8'));
const { height, pad } = earthTerrain(environment);

function run({ hasThrusters = false, ...options } = {}) {
  return createRoverRun({ config: environment, groundHeight: height, pad, ...options,
    build: { ...defaultBuild, motion: hasThrusters ? 'thrusters' : 'wheels' } });
}

function step(sim, seconds) {
  for (let i = 0; i < seconds * 60; i++) sim.update(1 / 60);
}

test('all engine and fuel combinations start, but unsupported pairs fail ignition before the rover moves', () => {
  const expected = {
    electric: ['brushless_motor', 'sealed_drive'], gas: ['turbine', 'sealed_drive'],
    nuclear: ['sealed_drive'], gasoline: ['turbine', 'piston_engine'],
  };
  const engines = componentGroups.find(({ id }) => id === 'engine').components;
  const fuels = componentGroups.find(({ id }) => id === 'fuel').components;
  for (const engine of engines) for (const fuel of fuels) {
    const sim = createRoverRun({ config: environment, groundHeight: height, pad,
      build: { ...defaultBuild, engine: engine.id, fuel: fuel.id } });
    sim.update(1 / 60);
    assert.equal(sim.snapshot().phase, 'ready');
    assert.equal(sim.start(), true);
    assert.equal(sim.snapshot().phase, 'running');
    sim.setControls({ throttle: 1 });
    sim.update(1 / 60);
    const result = sim.snapshot();
    if (expected[fuel.id].includes(engine.id)) {
      assert.equal(result.phase, 'running');
      assert.ok(result.distance > 0);
    } else {
      assert.equal(result.phase, 'failed');
      assert.equal(result.distance, 0);
      assert.equal(result.speed, 0);
      assert.equal(result.log.at(-2).text, `Engine–fuel incompatibility: ${engine.name} cannot use ${fuel.name}. The engine failed to start.`);
      assert.match(result.log.at(-1).text, /^Final conditions: /);
      createRunTraceReporter(trace => assert.equal(traceOutcome(trace).phase, 'failed'))(result);
    }
  }
});

test('all planets offer six distinct locations with temperature profiles for every Sun position', () => {
  const planetsDir = new URL('../planets/', import.meta.url);
  for (const file of readdirSync(planetsDir).filter(name => name.endsWith('.json'))) {
    const { id } = JSON.parse(readFileSync(new URL(file, planetsDir), 'utf8'));
    const locations = getPlanetLocations(id);
    assert.equal(locations.length, 6, id);
    assert.equal(new Set(locations.map(location => location.id)).size, 6, id);
    for (const sun of sunPositions) {
      assert.ok(locations.every(location => Number.isFinite(location.temperatures[sun.id])), `${id}: ${sun.id}`);
    }
  }
});

test('location and Sun position change outside temperature without moving the test range', () => {
  const lisbon = getPlanetLocation('earth', 'lisbon');
  const cairo = getPlanetLocation('earth', 'cairo');
  const sim = run({ location: cairo, sunPosition: 'high_sun' });
  sim.start();
  const day = sim.snapshot();
  const night = run({ location: cairo, sunPosition: 'below_horizon' }).snapshot();
  const coolerSite = run({ location: lisbon, sunPosition: 'high_sun' }).snapshot();
  assert.equal(day.temperature, cairo.temperatures.high_sun - day.altitude * (environment.atmosphere.lapseRate ?? 0.0065));
  assert.ok(day.temperature > night.temperature);
  assert.ok(day.temperature > coolerSite.temperature);
  assert.equal(day.altitude, coolerSite.altitude);
  assert.equal(day.pressure, coolerSite.pressure);
  assert.equal(day.log.find(entry => entry.kind === 'location').locationId, 'cairo');
  assert.ok(day.log.find(entry => entry.kind === 'environment').text.includes(`${day.temperature.toFixed(1)} °C`));
});

test('the Earth starting heading reaches exactly 1 km before passing', () => {
  const sim = run();
  sim.start();
  const initial = sim.snapshot();
  assert.match(initial.log[0].text, /Simulation begin/);
  assert.match(initial.log[1].text, /Initial environment/);
  sim.setSpeed(MAX_SPEED);
  step(sim, 26);
  assert.ok(sim.snapshot().distance < PASS_DISTANCE);
  assert.equal(sim.snapshot().passed, false);
  step(sim, 2);
  const end = sim.snapshot();
  assert.equal(end.distance, PASS_DISTANCE);
  assert.equal(end.z - initial.z > 999.99, true);
  assert.equal(end.passed, true);
  assert.equal(end.speed, 0);
  assert.equal(end.targetSpeed, 0);
  assert.ok(end.log.some(entry => /Conditions at 250 m/.test(entry.text)));
  assert.match(end.log.findLast(entry => entry.kind === 'result').text, /Build passed/);
  assert.match(end.log.findLast(entry => entry.kind === 'environment').text, /Final conditions/);
  sim.setSpeed(MAX_SPEED);
  step(sim, 2);
  assert.deepEqual(sim.snapshot(), end);
});

test('steering changes the ground track; only installed thrusters can climb', () => {
  const wheels = run();
  wheels.start();
  wheels.lift(1);
  step(wheels, 2);
  assert.equal(wheels.snapshot().altitude, pad.y);
  wheels.steer(1);
  wheels.setSpeed(5);
  step(wheels, 2);
  assert.ok(wheels.snapshot().x < pad.x);

  const thrusters = run({ hasThrusters: true });
  thrusters.start();
  thrusters.lift(1);
  step(thrusters, 2);
  assert.equal(thrusters.snapshot().altitude, pad.y + 5);
  assert.equal(thrusters.snapshot().distance, 0);
  assert.ok(thrusters.snapshot().pressure < wheels.snapshot().pressure);
  thrusters.lift(-1);
  step(thrusters, 2);
  assert.equal(thrusters.snapshot().altitude, pad.y);
});

test('a steering input eases toward five degrees instead of snapping the heading', () => {
  const sim = run();
  sim.start();
  sim.steer(1);
  assert.equal(sim.snapshot().heading, 0);
  const target = -Math.PI / 36;
  let last = 0;
  for (let i = 0; i < 60; i++) {
    sim.update(1 / 60);
    const heading = sim.snapshot().heading;
    assert.ok(heading <= last && heading >= target);
    if (i === 0) assert.ok(heading > target);
    last = heading;
  }
  assert.ok(Math.abs(last - target) < 0.0001);
});

test('hold controls drive, steer and reverse; releasing them brings the rover to a stop', () => {
  const sim = run({ groundHeight: () => 2 });
  sim.setControls({ throttle: 1 });
  sim.start();
  step(sim, 1);
  assert.equal(sim.snapshot().distance, 0);
  sim.setControls({ throttle: 1, turn: 1 });
  step(sim, 1);
  assert.ok(sim.snapshot().x > pad.x && sim.snapshot().z > pad.z);
  assert.ok(sim.snapshot().steerAngle > 0);
  sim.setControls();
  step(sim, 2);
  const stopped = sim.snapshot();
  assert.equal(stopped.speed, 0);
  sim.setControls({ throttle: -1 });
  step(sim, 1);
  const reversed = sim.snapshot();
  assert.ok(reversed.speed < 0 && reversed.travel < stopped.travel);
  assert.ok(reversed.z < stopped.z && reversed.distance > stopped.distance);
});

test('boost moves the rover without throttle; hover lifts only a thruster build and returns on release', () => {
  const wheels = run({ groundHeight: () => 2 });
  wheels.start();
  wheels.setControls({ boost: true, hover: true });
  step(wheels, 1);
  assert.ok(wheels.snapshot().boosting && wheels.snapshot().distance > 0);
  assert.equal(wheels.snapshot().hovering, false);
  assert.equal(wheels.snapshot().altitude, 2);
  wheels.setControls();
  step(wheels, 2);
  assert.equal(wheels.snapshot().boosting, false);
  assert.equal(wheels.snapshot().speed, 0);

  const thrusters = run({ hasThrusters: true, groundHeight: () => 2 });
  thrusters.start();
  thrusters.setControls({ hover: true });
  step(thrusters, 1);
  assert.ok(thrusters.snapshot().hovering && thrusters.snapshot().altitude > 2);
  assert.equal(thrusters.snapshot().distance, 0);
  thrusters.setControls();
  step(thrusters, 1);
  assert.equal(thrusters.snapshot().altitude, 2);
});

test('water contact fails the run and does not award distance through the water', () => {
  const sim = run({ pad: { x: 0, z: 0 }, groundHeight: (_x, z) => z < 5 ? 2 : -5 });
  sim.start();
  sim.setSpeed(MAX_SPEED);
  step(sim, 3);
  const snapshot = sim.snapshot();
  assert.ok(snapshot.distance < 5);
  assert.equal(snapshot.speed, 0);
  assert.equal(snapshot.targetSpeed, 0);
  assert.equal(snapshot.passed, false);
  assert.equal(snapshot.phase, 'failed');
  assert.match(snapshot.log.at(-2).text, /Incident: Water contact damaged/);
  assert.match(snapshot.log.at(-1).text, /Final conditions/);
  assert.equal(snapshot.log.at(-1).kind, 'environment');
  step(sim, 2);
  assert.deepEqual(sim.snapshot(), snapshot);
});

test('the test-range boundary stops the rover before it leaves the map', () => {
  const sim = run({ config: { ...environment, size: 20 }, pad: { x: 0, z: 0 }, groundHeight: () => 2 });
  sim.start();
  sim.setSpeed(MAX_SPEED);
  step(sim, 3);
  const snapshot = sim.snapshot();
  assert.ok(snapshot.z < 8);
  assert.equal(snapshot.speed, 0);
  assert.equal(snapshot.phase, 'failed');
  assert.match(snapshot.log.at(-2).text, /boundary/);
});

test('the run clock starts with Start, counts idle time, and freezes when the engineer ends the run', () => {
  const sim = run();
  sim.setSpeed(MAX_SPEED);
  step(sim, 2);
  assert.equal(sim.snapshot().elapsed, 0);
  assert.deepEqual(sim.snapshot().log, []);
  assert.equal(sim.start(), true);
  assert.equal(sim.start(), false);
  assert.deepEqual(sim.snapshot().log.filter(entry => entry.kind === 'solar').map(entry => entry.sunPosition), ['high_sun']);
  step(sim, 2);
  assert.ok(Math.abs(sim.snapshot().elapsed - 2) < 1e-10);
  assert.equal(sim.snapshot().distance, 0);
  sim.end();
  const end = sim.snapshot();
  assert.equal(end.phase, 'ended');
  assert.match(end.log.findLast(entry => entry.kind === 'result').text, /Engineer ended the simulation/);
  assert.match(end.log.findLast(entry => entry.kind === 'environment').text, /Final conditions/);
  step(sim, 2);
  assert.deepEqual(sim.snapshot(), end);
});

test('glare and darkness trigger their own timed hazards for the optical camera', () => {
  for (const [sunPosition, hazardId, exposure] of [['low_sun', 'solar_glare', 12], ['below_horizon', 'low_light', 7]]) {
    const sim = run({ sunPosition });
    sim.start();
    assert.equal(sim.snapshot().log.find(entry => entry.kind === 'solar').hazardId, hazardId);
    step(sim, exposure - 1);
    assert.equal(sim.snapshot().phase, 'running');
    step(sim, 1);
    assert.equal(sim.snapshot().phase, 'failed');
    assert.equal(sim.snapshot().log.find(entry => entry.kind === 'result').failure.hazardId, hazardId);
  }
});

test('an unaffected sensor can qualify on Earth below the horizon', () => {
  const sim = createRoverRun({ config: environment, groundHeight: height, pad, sunPosition: 'below_horizon',
    build: { ...defaultBuild, sensor: 'terrain_radar' } });
  sim.start();
  sim.setSpeed(MAX_SPEED);
  step(sim, 28);
  assert.equal(sim.snapshot().phase, 'passed');
});

test('a tree strike fails the build, but passing above the same tree is allowed', () => {
  const options = { pad: { x: 0, z: 0 }, groundHeight: () => 2,
    obstacles: [{ x: 0, z: 8, radius: 1, bottom: 2, top: 6 }] };
  const wheels = run(options);
  wheels.start();
  wheels.setSpeed(MAX_SPEED);
  step(wheels, 3);
  assert.equal(wheels.snapshot().phase, 'failed');
  assert.match(wheels.snapshot().log.at(-2).text, /Tree impact damaged/);
  assert.ok(wheels.snapshot().distance < 8);

  const thrusters = run({ ...options, hasThrusters: true });
  thrusters.start();
  thrusters.lift(1);
  step(thrusters, 2);
  thrusters.setSpeed(MAX_SPEED);
  step(thrusters, 3);
  assert.equal(thrusters.snapshot().phase, 'running');
  assert.ok(thrusters.snapshot().distance > 8);
});

