import { captureBuild, defaultBuild, describeBuild, exposureFailures, powertrainFailure, usesThrusters } from './build-compatibility.js';
import { DEFAULT_SUN_POSITION, describeSunPosition, getSunPosition } from './solar-conditions.js';

export const PASS_DISTANCE = 1000;
export const MAX_SPEED = 40; // metres per second
const DRIVE_SPEED = 22;
const HOVER_RISE = 1.45;

export function createRoverRun({ config, groundHeight, pad, build: selection = defaultBuild, obstacles = [], sunPosition = DEFAULT_SUN_POSITION, location }) {
  const build = captureBuild(selection);
  const hasThrusters = usesThrusters(build);
  const sun = getSunPosition(sunPosition);
  const activeHazards = [...(config.hazards ?? []), ...(sun.hazard ? [sun.hazard] : [])];
  const firstIncompatibility = exposureFailures(build, activeHazards)[0];
  const startupFailure = powertrainFailure(build);
  const atmosphere = config.atmosphere;
  const referenceTemperature = location?.temperatures[sun.id] ?? atmosphere.temperatureC;
  const flight = config.flight;
  let { x, z } = pad;
  let clearance = flight?.startAltitude ?? 0;
  let altitude = groundHeight(x, z) + clearance;
  let heading = 0;
  let steeringTarget = 0;
  let liftTarget = clearance;
  let speed = 0;
  let targetSpeed = 0;
  let distance = 0;
  let travel = 0;
  let steerAngle = 0;
  let controls;
  let elapsed = 0;
  let nextSample = 250;
  let phase = 'ready';
  let startedAt = null;
  let log = [];

  function record(text, kind, evidence) {
    log = [...log, Object.freeze({ time: Math.round(elapsed * 1000) / 1000, text, kind, ...evidence })];
  }

  function readAtmosphere() {
    const vacuum = atmosphere.pressureKpa === 0;
    return {
      temperature: referenceTemperature - altitude * (atmosphere.lapseRate ?? 0.0065),
      pressure: atmosphere.pressureKpa * Math.exp(-altitude / (atmosphere.scaleHeight ?? 8400)),
      radiation: atmosphere.radiationUsvH,
      turbulence: vacuum ? 0 : Math.max(0, atmosphere.turbulenceMs + (clearance - (flight?.startAltitude ?? 0)) * 0.015 + Math.sin(distance / 80) * 0.15),
    };
  }

  function environmentLog(label) {
    const { temperature, pressure, radiation, turbulence } = readAtmosphere();
    record(`${label}: ${altitude.toFixed(1)} m ${flight ? 'above cloud reference' : 'altitude'}, ${temperature.toFixed(1)} °C, ${pressure.toFixed(1)} kPa, ${radiation.toFixed(2)} µSv/h, ${turbulence.toFixed(1)} m/s turbulence.`, 'environment');
  }

  function finish(state, text, evidence) {
    phase = state;
    speed = targetSpeed = 0;
    controls = undefined;
    steerAngle = 0;
    record(text, 'result', evidence);
    environmentLog('Final conditions');
  }

  function checkExposure() {
    if (!firstIncompatibility || elapsed + 1e-9 < firstIncompatibility.exposureSeconds) return false;
    const failure = firstIncompatibility;
    finish('failed', `${failure.hazardName} — ${failure.componentName}: ${failure.effect}`, { failure });
    return true;
  }

  function hitObstacle(nextX, nextZ, nextAltitude) {
    const dx = nextX - x;
    const dz = nextZ - z;
    const segment = dx * dx + dz * dz;
    return obstacles.find(tree => {
      const t = segment ? Math.max(0, Math.min(1, ((tree.x - x) * dx + (tree.z - z) * dz) / segment)) : 0;
      const radius = tree.radius + 1.15;
      const offsetX = x + dx * t - tree.x;
      const offsetZ = z + dz * t - tree.z;
      if (offsetX * offsetX + offsetZ * offsetZ > radius * radius) return false;
      return Math.min(altitude, nextAltitude) <= tree.top && Math.max(altitude, nextAltitude) + 2.4 >= tree.bottom;
    });
  }

  function update(dt) {
    if (phase !== 'running') return;
    elapsed += dt;
    if (startupFailure) {
      finish('failed', startupFailure);
      return;
    }
    if (checkExposure()) return;
    if (controls) {
      const { throttle, turn, boost } = controls;
      targetSpeed = boost ? Math.max(throttle, 0.85) * MAX_SPEED : throttle * DRIVE_SPEED;
      steerAngle += (turn * 0.44 - steerAngle) * -Math.expm1(-9 * dt);
      heading += steerAngle * speed * dt * 0.23;
      steeringTarget = heading;
    } else {
      const turn = steeringTarget - heading;
      heading = Math.abs(turn) < 0.0001 ? steeringTarget : heading + turn * -Math.expm1(-9 * dt);
    }
    const hoverTarget = Math.min(flight?.maxAltitude ?? 30, liftTarget + (controls?.hover ? HOVER_RISE : 0));
    if (!speed && !targetSpeed && clearance === hoverTarget) return;
    const maxLift = (flight ? 14 : 3) * dt;
    const liftDelta = Math.max(-maxLift, Math.min(maxLift, hoverTarget - clearance));
    const nextClearance = clearance + liftDelta;
    const acceleration = (controls?.boost ? 18 : 10) * dt;
    speed += Math.max(-acceleration, Math.min(acceleration, targetSpeed - speed));
    const step = Math.sign(speed) * Math.min(Math.abs(speed) * dt, PASS_DISTANCE - distance);
    const nextX = x + Math.sin(heading) * step;
    const nextZ = z + Math.cos(heading) * step;
    const nextGround = groundHeight(nextX, nextZ);
    const nextAltitude = nextGround + nextClearance;
    const edge = config.size / 2 - 2;
    let incident;
    if (Math.abs(nextX) >= edge || Math.abs(nextZ) >= edge) incident = 'Test range boundary reached.';
    if (nextGround <= config.waterLevel && nextAltitude <= config.waterLevel) incident ??= 'Water contact damaged the rover.';
    if (flight && nextAltitude <= flight.minAltitude) incident ??= 'Rover descended into the hazardous cloud layer.';
    const impact = hitObstacle(nextX, nextZ, nextAltitude);
    if (impact) incident ??= impact.kind === 'rock' ? 'Rock impact damaged the rover.' : 'Tree impact damaged the rover.';
    if (incident) {
      finish('failed', `Incident: ${incident} Run failed.`);
      return;
    }

    x = nextX;
    z = nextZ;
    clearance = nextClearance;
    altitude = nextAltitude;
    travel += step;
    distance += Math.abs(step);
    if (distance >= nextSample && distance < PASS_DISTANCE) {
      environmentLog(`Conditions at ${nextSample.toLocaleString('en-US')} m`);
      nextSample += 250;
    }
    if (distance >= PASS_DISTANCE) {
      finish('passed', 'Build passed this range: 1,000 m traveled.');
    }
  }

  return {
    update,
    start() {
      if (phase !== 'ready') return false;
      startedAt = Date.now();
      phase = 'running';
      record(`Simulation begin — ${config.name}. Goal: travel 1,000 m.`, 'start');
      if (location) record(`Location: ${location.name}.`, 'location', { locationId: location.id });
      environmentLog('Initial environment');
      record(`Installed build — ${describeBuild(build)}.`, 'build', { build });
      record(`Sun position: ${describeSunPosition(sun)}. ${sun.description}`, 'solar', { sunPosition: sun.id, hazardId: sun.hazard });
      if (!startupFailure) checkExposure();
      return true;
    },
    end() { if (phase === 'running') finish('ended', 'Engineer ended the simulation before qualification.'); },
    interrupt() { if (phase === 'running') finish('failed', 'Simulation interrupted because the renderer stopped.'); },
    crash(text) { if (phase === 'running') finish('failed', `Incident: ${text} Run failed.`); },
    setControls({ throttle = 0, turn = 0, boost = false, hover = false } = {}) {
      if (phase === 'running') controls = { throttle, turn, boost, hover: hasThrusters && hover };
    },
    steer(direction) {
      if (phase !== 'running') return;
      const maxLead = Math.PI / 5;
      const requested = steeringTarget - direction * Math.PI / 36;
      steeringTarget = Math.max(heading - maxLead, Math.min(heading + maxLead, requested));
    },
    lift(direction) {
      if (hasThrusters && phase === 'running') {
        liftTarget = Math.max(0, Math.min(flight?.maxAltitude ?? 30, liftTarget + direction * (flight ? 15 : 5)));
      }
    },
    setSpeed(value) {
      if (phase === 'running' && Number.isFinite(value)) targetSpeed = Math.max(0, Math.min(MAX_SPEED, value));
    },
    snapshot() {
      return { x, z, altitude, heading, speed, targetSpeed, distance, elapsed, phase, startedAt, passed: phase === 'passed', build, log,
        travel, steerAngle, boosting: !!controls?.boost, hovering: !!controls?.hover,
        hoverHeight: Math.max(0, clearance - liftTarget), ...readAtmosphere() };
    },
  };
}
