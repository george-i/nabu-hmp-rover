import * as THREE from 'three/webgpu';
import { coinReached } from './coins.js';
import { defaultBuild } from './build-compatibility.js';
import { buildHeavyRover } from './heavy-rover.js';
import { seededRandom } from './earth-visuals.js';

const NPC_RADIUS = 1.7;
const COLLISION_DISTANCE = 3.4;
const SPEED = 15;
const TURN_RATE = 1.5;
const AVOID_RANGE = 9;
const FINISH_DISTANCE = 1000;
const SPAWN_OFFSETS = [-14, 14, -26, 26, -38, 38];
const THEMES = ['cyan', 'magenta', 'gold'];

const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createNpcFleet({ config, pad, groundHeight, obstacles, count = 3 }) {
  const random = seededRandom(config.seed + 733);
  const flight = config.flight;
  const edge = config.size / 2 - 2;
  const altitudeAt = (x, z) => flight ? flight.startAltitude : groundHeight(x, z);
  const clear = x => !obstacles.some(o => Math.hypot(o.x - x, o.z - (pad.z + 3)) < o.radius + 5) && Math.abs(x) < edge - 5;
  const npcs = SPAWN_OFFSETS.map(offset => pad.x + offset).filter(clear).slice(0, count).map((x, index) => ({
    id: index + 1, plate: `NPC-${index + 1}`, theme: THEMES[index % THEMES.length],
    x, z: pad.z + 3, altitude: altitudeAt(x, pad.z + 3), heading: 0, speed: 0, travel: 0, steer: 0,
    skill: 0.7 + random() * 0.25, pace: 0.85 + random() * 0.3, state: 'driving', target: null,
  }));
  let started = false;

  function chooseTarget(npc, coins, claimed) {
    let best = null;
    let bestScore = Infinity;
    for (const slot of coins) {
      if (slot.z < npc.z - 8) continue;
      const taken = npcs.some(other => other !== npc && other.state === 'driving' && other.target?.distance === slot.distance);
      const score = Math.hypot(slot.x - npc.x, slot.z - npc.z) + (taken || claimed.has(slot.distance) ? 80 : 0);
      if (score < bestScore) { best = slot; bestScore = score; }
    }
    return best;
  }

  function overlapsVertically(o, altitude) {
    return altitude <= o.top && altitude + 2.4 >= o.bottom;
  }

  function steerFrom(npc, target, player) {
    let dx = target.x - npc.x, dz = target.z - npc.z;
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const ahead = { x: Math.sin(npc.heading), z: Math.cos(npc.heading) };
    const push = (ox, oz, reach) => {
      const ox2 = npc.x - ox, oz2 = npc.z - oz;
      const distance = Math.hypot(ox2, oz2);
      if (distance >= reach || distance === 0) return;
      if ((-ox2 * ahead.x - oz2 * ahead.z) / distance < -0.3) return;
      const weight = (1 - distance / reach) * 3.2 * npc.skill / distance;
      dx += ox2 * weight;
      dz += oz2 * weight;
    };
    for (const o of obstacles) if (overlapsVertically(o, npc.altitude)) push(o.x, o.z, o.radius + NPC_RADIUS + AVOID_RANGE);
    for (const other of npcs) if (other !== npc) push(other.x, other.z, 12);
    if (player) push(player.x, player.z, 12);
    return Math.atan2(dx, dz);
  }

  function crash(npc, reason, events) {
    if (npc.state === 'crashed') return;
    npc.state = 'crashed';
    npc.speed = 0;
    events.push({ type: 'crash', npc, reason });
  }

  return {
    npcs,
    start() { started = true; },
    update(dt, player, coins) {
      const events = [];
      if (!started) return events;
      const claimed = new Set();
      for (const npc of npcs) {
        if (npc.state !== 'driving') continue;
        npc.target = chooseTarget(npc, coins.filter(slot => !claimed.has(slot.distance)), claimed);
        const finishLine = { x: pad.x, z: pad.z + FINISH_DISTANCE, y: npc.altitude };
        if (!npc.target && npc.z >= finishLine.z - 6) {
          npc.state = 'finished';
          npc.speed = 0;
          continue;
        }
        const goal = npc.target ?? finishLine;
        const turn = wrap(steerFrom(npc, goal, player) - npc.heading);
        const turnStep = Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, turn));
        npc.heading += turnStep;
        npc.steer = Math.max(-0.44, Math.min(0.44, turn));
        const targetSpeed = SPEED * npc.pace * (1 - 0.5 * Math.min(1, Math.abs(turn)));
        npc.speed += Math.max(-8 * dt, Math.min(8 * dt, targetSpeed - npc.speed));
        const step = npc.speed * dt;
        const nextX = npc.x + Math.sin(npc.heading) * step;
        const nextZ = npc.z + Math.cos(npc.heading) * step;
        if (flight) {
          const wanted = Math.max(flight.minAltitude + 8, Math.min(flight.maxAltitude, goal.y ?? npc.altitude));
          npc.altitude += Math.max(-12 * dt, Math.min(12 * dt, wanted - npc.altitude));
        } else {
          npc.altitude = groundHeight(nextX, nextZ);
        }
        npc.x = nextX;
        npc.z = nextZ;
        npc.travel += step;
        if (Math.abs(nextX) >= edge || Math.abs(nextZ) >= edge) { crash(npc, 'left the test range', events); continue; }
        if (obstacles.some(o => Math.hypot(o.x - npc.x, o.z - npc.z) < o.radius + NPC_RADIUS * 0.7 && overlapsVertically(o, npc.altitude))) {
          crash(npc, 'hit an obstacle', events);
          continue;
        }
        const slot = coins.find(s => !claimed.has(s.distance) && coinReached(s, npc, flight));
        if (slot) {
          claimed.add(slot.distance);
          events.push({ type: 'coin', npc, slot });
        }
      }
      const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < COLLISION_DISTANCE && Math.abs(a.altitude - b.altitude) < 4;
      for (let i = 0; i < npcs.length; i++) for (let j = i + 1; j < npcs.length; j++) {
        const a = npcs[i], b = npcs[j];
        if (!near(a, b) || (a.state !== 'driving' && b.state !== 'driving')) continue;
        crash(a, `collided with ${b.plate}`, events);
        crash(b, `collided with ${a.plate}`, events);
      }
      if (player) for (const npc of npcs) {
        if (npc.state === 'driving' && near(npc, player)) {
          crash(npc, 'collided with the player rover', events);
          events.push({ type: 'player-collision', npc });
        } else if (npc.state === 'crashed' && near(npc, player) && !npc.contacted) {
          npc.contacted = true;
          events.push({ type: 'player-collision', npc });
        }
      }
      return events;
    },
  };
}

export function createNpcView(scene, track, fleet, config) {
  const smokeGeometry = track(new THREE.SphereGeometry(0.7, 10, 8));
  const views = fleet.npcs.map(npc => {
    const rover = buildHeavyRover(track, { plate: npc.plate, build: defaultBuild });
    rover.setTheme(npc.theme);
    scene.add(rover.root);
    const smoke = [0, 1, 2].map(() => {
      const puff = new THREE.Mesh(smokeGeometry, track(new THREE.MeshBasicMaterial({ color: 0x3a3a3a, transparent: true, opacity: 0.5, depthWrite: false })));
      puff.visible = false;
      scene.add(puff);
      return puff;
    });
    return { npc, rover, smoke };
  });
  return {
    update(time) {
      for (const { npc, rover, smoke } of views) {
        const crashed = npc.state === 'crashed';
        rover.root.position.set(npc.x, npc.altitude, npc.z);
        rover.root.rotation.y = npc.heading;
        rover.pose({ travel: npc.travel, steer: crashed ? 0 : npc.steer, time: time * 1000, pitch: crashed ? -0.14 : 0, roll: crashed ? 0.32 : 0,
          hover: config.flight && !crashed ? 0.4 : 0 });
        smoke.forEach((puff, index) => {
          puff.visible = crashed;
          if (!crashed) return;
          const age = (time * 0.6 + index / smoke.length) % 1;
          puff.position.set(npc.x, npc.altitude + 1.2 + age * 5, npc.z);
          puff.scale.setScalar(0.7 + age * 1.8);
          puff.material.opacity = 0.55 * (1 - age);
        });
      }
    },
  };
}
