import * as THREE from 'three/webgpu';
import { seededRandom } from './earth-visuals.js';

const LANE_HALF_WIDTH = 70;
const START_CLEARANCE = 45;
const FINISH_DISTANCE = 1000;
const COIN_SPACING = 100;

// Obstacle mix per planet. `count` is the number of placed objects of that kind along the run.
const MIXES = {
  mercury: [['boulder', 46], ['spire', 14], ['crate', 8]],
  venus: [['columns', 14], ['boulder', 30], ['spire', 14]],
  mars: [['mesa', 12], ['boulder', 40], ['crate', 8]],
  earth: [['log', 22], ['boulder', 26]],
  jupiter: [['stormcell', 16], ['hail', 22]],
  saturn: [['stormcell', 10], ['hail', 28]],
  uranus: [['stormcell', 10], ['hail', 28]],
  neptune: [['stormcell', 18], ['hail', 20]],
};

function fits(x, z, radius, config, pad) {
  const edge = config.size / 2 - 6;
  if (Math.abs(x) + radius > edge || Math.abs(z) + radius > edge) return false;
  const along = z - pad.z;
  if (along < START_CLEARANCE + radius || along > FINISH_DISTANCE - 15 - radius) return false;
  // Keep the coin line and the gates reachable: no solid object may sit on a coin or finish gate.
  const nearestGate = Math.round(along / COIN_SPACING) * COIN_SPACING;
  return Math.hypot(x - pad.x, along - nearestGate) > radius + 5;
}

export function planObstacles({ config, pad, height, id }) {
  const random = seededRandom(config.seed + 311);
  const mix = MIXES[id] ?? MIXES.mars;
  const isFlight = config.type === 'clouds';
  const placed = [];
  for (const [kind, count] of mix) {
    let made = 0;
    for (let attempt = 0; made < count && attempt < count * 30; attempt++) {
      const x = pad.x + (random() - 0.5) * 2 * LANE_HALF_WIDTH;
      const z = pad.z + START_CLEARANCE + random() * (FINISH_DISTANCE - START_CLEARANCE - 15);
      const item = shape(kind, random, isFlight, config);
      if (!fits(x, z, item.reach, config, pad)) continue;
      const y = isFlight ? item.altitude : height(x, z);
      if (!isFlight && config.waterLevel !== undefined && y < config.waterLevel + 0.6) continue;
      if (placed.some(other => Math.hypot(other.x - x, other.z - z) < other.reach + item.reach + 1.5)) continue;
      placed.push({ ...item, x, y, z, colliders: item.colliders(x, y, z) });
      made++;
    }
  }
  return placed;
}

function shape(kind, random, isFlight, config) {
  const yaw = random() * Math.PI * 2;
  const tint = 0.78 + random() * 0.4;
  const flightBand = config.flight ? { low: config.flight.startAltitude - 55, high: config.flight.startAltitude + 55 } : null;
  switch (kind) {
    case 'boulder': {
      const width = 1.6 + random() * random() * 5.5;
      const heightScale = width * (0.6 + random() * 0.4);
      return { kind, yaw, tint, width, heightScale, reach: width,
        colliders: (x, y, z) => [{ x, z, bottom: y, top: y + heightScale * 1.25, radius: width }] };
    }
    case 'spire': {
      const radius = 1.6 + random() * 2.2;
      const heightScale = 9 + random() * 13;
      return { kind, yaw, tint, radius, heightScale, reach: radius,
        colliders: (x, y, z) => [{ x, z, bottom: y, top: y + heightScale, radius: radius * 0.8 }] };
    }
    case 'mesa': {
      const radius = 7 + random() * 8;
      const heightScale = 5 + random() * 8;
      return { kind, yaw, tint, radius, heightScale, reach: radius,
        colliders: (x, y, z) => [{ x, z, bottom: y, top: y + heightScale, radius: radius * 0.92 }] };
    }
    case 'columns': {
      const members = Array.from({ length: 5 + Math.floor(random() * 4) }, (_, index) => {
        const angle = (index / 7) * Math.PI * 2 + random() * 0.6;
        const spread = index === 0 ? 0 : 1.4 + random() * 2.6;
        return { dx: Math.cos(angle) * spread, dz: Math.sin(angle) * spread, radius: 0.9 + random() * 0.7, heightScale: 2.5 + random() * 6 };
      });
      return { kind, yaw, tint, members, reach: 5.5,
        colliders: (x, y, z) => members.map(m => ({ x: x + m.dx, z: z + m.dz, bottom: y, top: y + m.heightScale, radius: m.radius })) };
    }
    case 'crate': {
      const size = 2.4 + random() * 1.8;
      return { kind, yaw, tint, size, reach: size * 0.75,
        colliders: (x, y, z) => [{ x, z, bottom: y, top: y + size, radius: size * 0.72 }] };
    }
    case 'log': {
      const length = 6 + random() * 6;
      const radius = 0.7 + random() * 0.45;
      return { kind, yaw, tint, length, radius, reach: length / 2,
        colliders: (x, y, z) => [-0.34, 0, 0.34].map(share => ({
          x: x + Math.cos(yaw) * length * share, z: z - Math.sin(yaw) * length * share, bottom: y, top: y + radius * 2, radius: radius + 0.35,
        })) };
    }
    case 'hail': {
      const radius = 3 + random() * 7;
      const altitude = flightBand.low + random() * (flightBand.high - flightBand.low);
      return { kind, yaw, tint, radius, altitude, reach: radius,
        colliders: (x, y, z) => [{ x, z, bottom: y - radius, top: y + radius, radius }] };
    }
    default: {
      const radius = 12 + random() * 12;
      const altitude = flightBand.low + random() * (flightBand.high - flightBand.low);
      return { kind: 'stormcell', yaw, tint, radius, altitude, reach: radius,
        colliders: (x, y, z) => [{ x, z, bottom: y - radius * 0.85, top: y + radius * 0.85, radius: radius * 0.85 }] };
    }
  }
}

const GEOMETRIES = {
  boulder: () => new THREE.DodecahedronGeometry(1),
  spire: () => new THREE.ConeGeometry(1, 1, 7, 1),
  mesa: () => new THREE.CylinderGeometry(0.72, 1, 1, 12),
  columns: () => new THREE.CylinderGeometry(1, 1.08, 1, 6),
  crate: () => new THREE.BoxGeometry(1, 1, 1),
  log: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  hail: () => new THREE.IcosahedronGeometry(1, 0),
  stormcell: () => new THREE.SphereGeometry(1, 20, 14),
};

export function addObstacles(scene, config, track, { pad, height }, id) {
  const plan = planObstacles({ config, pad, height, id });
  const groups = new Map();
  for (const item of plan) {
    const entries = item.kind === 'columns' ? item.members.map(member => ({ item, member })) : [{ item }];
    if (!groups.has(item.kind)) groups.set(item.kind, []);
    groups.get(item.kind).push(...entries);
  }
  const rock = new THREE.Color(config.rock);
  const accent = new THREE.Color(config.accent);
  const ice = new THREE.Color(0xdff3ff).lerp(accent, 0.25);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();

  for (const [kind, entries] of groups) {
    const isStorm = kind === 'stormcell';
    const base = kind === 'crate' ? new THREE.Color(0x8c949c) : kind === 'log' ? new THREE.Color(0x5b4128)
      : kind === 'hail' ? ice : isStorm ? accent : rock;
    const material = track(isStorm
      ? new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false })
      : new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: kind !== 'log', roughness: kind === 'crate' ? 0.45 : 0.95, metalness: kind === 'crate' ? 0.6 : 0 }));
    const mesh = track(new THREE.InstancedMesh(track(GEOMETRIES[kind]()), material, entries.length));
    mesh.frustumCulled = false;
    entries.forEach(({ item, member }, index) => {
      const { x, y, z, yaw } = item;
      transform.rotation.set(0, yaw, 0);
      transform.scale.set(1, 1, 1);
      if (kind === 'boulder') {
        transform.position.set(x, y + item.heightScale * 0.25, z);
        transform.scale.set(item.width, item.heightScale, item.width * 0.8);
      } else if (kind === 'spire') {
        transform.position.set(x, y + item.heightScale / 2, z);
        transform.scale.set(item.radius, item.heightScale, item.radius);
      } else if (kind === 'mesa') {
        transform.position.set(x, y + item.heightScale / 2, z);
        transform.scale.set(item.radius, item.heightScale, item.radius);
      } else if (kind === 'columns') {
        transform.position.set(x + member.dx, y + member.heightScale / 2, z + member.dz);
        transform.scale.set(member.radius, member.heightScale, member.radius);
      } else if (kind === 'crate') {
        transform.position.set(x, y + item.size / 2 - 0.1, z);
        transform.scale.set(item.size, item.size * 0.85, item.size * 1.3);
      } else if (kind === 'log') {
        transform.position.set(x, y + item.radius * 0.8, z);
        transform.rotation.set(0, yaw, Math.PI / 2, 'YXZ');
        transform.scale.set(item.radius * 2, item.length, item.radius * 2);
      } else if (kind === 'hail') {
        transform.position.set(x, y, z);
        transform.scale.set(item.radius, item.radius * 0.85, item.radius * 0.9);
        transform.rotation.set(yaw, yaw * 1.7, 0);
      } else {
        transform.position.set(x, y, z);
        transform.scale.setScalar(item.radius);
      }
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
      color.copy(base).multiplyScalar(isStorm ? 1 : item.tint);
      mesh.setColorAt(index, color);
    });
    scene.add(mesh);
  }
  return plan.flatMap(item => item.colliders);
}
