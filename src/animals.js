import * as THREE from 'three/webgpu';
import { seededRandom } from './earth-visuals.js';

// Low-poly quadrupeds that wander on dry ground and birds that circle overhead. Decorative: they never collide with the rover.
const species = {
  deer: { len: 1.5, h: 0.6, w: 0.4, leg: 0.9, neck: 0.6, head: 0.3, antlers: 1, speed: 1.6 },
  sheep: { len: 1.0, h: 0.55, w: 0.45, leg: 0.45, neck: 0.25, head: 0.25, speed: 1.0 },
  camel: { len: 2.2, h: 0.9, w: 0.55, leg: 1.5, neck: 1.1, head: 0.4, hump: true, speed: 1.4 },
  goat: { len: 1.0, h: 0.5, w: 0.3, leg: 0.6, neck: 0.3, head: 0.25, speed: 1.4 },
  moose: { len: 2.4, h: 1.1, w: 0.7, leg: 1.5, neck: 0.6, head: 0.6, antlers: 2, speed: 1.5 },
  llama: { len: 1.4, h: 0.7, w: 0.45, leg: 1.1, neck: 1.0, head: 0.3, speed: 1.3 },
  tanuki: { len: 0.7, h: 0.3, w: 0.3, leg: 0.25, neck: 0.1, head: 0.22, speed: 1.2 },
  wallaby: { len: 0.9, h: 0.55, w: 0.3, leg: 0.6, neck: 0.4, head: 0.22, hop: true, speed: 2.4 },
  wombat: { len: 0.8, h: 0.4, w: 0.45, leg: 0.25, neck: 0.1, head: 0.25, speed: 0.9 },
};
const SIZE = 1.5;

export function createAnimals(scene, config, track, { height, pad }, spec = config.animals) {
  if (!spec) return { update() {} };
  const random = seededRandom(config.seed + 31);
  const box = track(new THREE.BoxGeometry());
  const materials = new Map();
  const paint = color => {
    if (!materials.has(color)) materials.set(color, track(new THREE.MeshStandardMaterial({ color, roughness: 0.9 })));
    return materials.get(color);
  };
  const dark = paint('#2a2522');
  const half = config.size / 2 - 40;
  const wet = (x, z) => height(x, z) < config.waterLevel + 0.5;
  const valid = (x, z) => Math.abs(x) < half && Math.abs(z) < half && !wet(x, z) && Math.hypot(x - pad.x, z - pad.z) > 25;

  function mesh(parent, material, position, scale, rotation = [0, 0, 0]) {
    const item = new THREE.Mesh(box, material);
    item.position.set(...position);
    item.scale.set(...scale);
    item.rotation.set(...rotation);
    parent.add(item);
    return item;
  }

  function walker(kind, color) {
    const s = species[kind];
    const group = new THREE.Group();
    const skin = paint(color);
    const { len, h, w, leg, neck, head } = Object.fromEntries(Object.entries(s).map(([key, value]) => [key, typeof value === 'number' ? value * SIZE : value]));
    mesh(group, skin, [0, leg + h / 2, 0], [w, h, len]);
    if (s.hump) mesh(group, skin, [0, leg + h + 0.25 * SIZE, -len * 0.1], [w * 0.8, 0.5 * SIZE, len * 0.25]);
    const neckTop = leg + h * 0.85 + neck * 0.5;
    mesh(group, skin, [0, leg + h * 0.9 + neck * 0.4, len / 2 + neck * 0.1], [w * 0.4, neck, w * 0.4], [s.neck > 0.3 ? 0.5 : 0.1, 0, 0]);
    mesh(group, skin, [0, neckTop + head * 0.2, len / 2 + neck * 0.35 + head * 0.4], [head * 0.8, head * 0.8, head * 1.3]);
    mesh(group, dark, [0, leg + h * 0.85, -len / 2 - 0.1], [0.12 * SIZE, 0.12 * SIZE, 0.3 * SIZE]);
    if (s.antlers) for (const side of [-1, 1]) {
      mesh(group, dark, [side * head * 0.5, neckTop + head * 0.9, len / 2 + neck * 0.35 + head * 0.2], [0.05 * SIZE, head * 1.4 * s.antlers, 0.05 * SIZE], [0, 0, -side * 0.5]);
    }
    const legs = [];
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * w * 0.38, leg, end * len * 0.36);
      mesh(pivot, skin, [0, -leg / 2, 0], [w * 0.28, leg, w * 0.28]);
      group.add(pivot);
      legs.push({ pivot, phase: side * end > 0 ? 0 : Math.PI });
    }
    return { group, legs, s };
  }

  function bird(color) {
    const group = new THREE.Group();
    const skin = paint(color);
    mesh(group, skin, [0, 0, 0], [0.35, 0.3, 0.9]);
    mesh(group, skin, [0, 0.05, 0.5], [0.2, 0.2, 0.3]);
    const wings = [-1, 1].map(side => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.15, 0.08, 0);
      mesh(pivot, skin, [side * 0.65, 0, 0], [1.3, 0.04, 0.45]);
      group.add(pivot);
      return { pivot, side };
    });
    group.scale.setScalar(SIZE * 1.4);
    return { group, wings };
  }

  function spawn() {
    for (let attempt = 0; attempt < 60; attempt++) {
      const nearTrail = random() < 0.65;
      const x = nearTrail ? pad.x + (random() - 0.5) * 420 : (random() - 0.5) * 2 * half;
      const z = nearTrail ? pad.z + 30 + random() * 1000 : (random() - 0.5) * 2 * half;
      if (valid(x, z)) return { x, z };
    }
    return { x: pad.x + 60, z: pad.z + 80 };
  }

  const herd = [];
  for (const group of [spec.ground, spec.extra]) {
    if (!group) continue;
    for (let i = 0; i < group.count; i++) {
      const { group: object, legs, s } = walker(group.kind, group.color);
      const { x, z } = spawn();
      scene.add(object);
      herd.push({ object, legs, s, x, z, heading: random() * Math.PI * 2, turnIn: random() * 6, speed: s.speed * (0.7 + random() * 0.5), stride: random() * 6 });
    }
  }
  const flock = [];
  for (let i = 0; i < (spec.birds?.count ?? 0); i++) {
    const { group, wings } = bird(spec.birds.color);
    const { x, z } = spawn();
    scene.add(group);
    flock.push({ group, wings, cx: x, cz: z, radius: 25 + random() * 60, rate: (0.12 + random() * 0.1) * (random() < 0.5 ? -1 : 1), angle: random() * Math.PI * 2, lift: 18 + random() * 22, flap: 7 + random() * 3 });
  }

  let last;
  return {
    update(time) {
      const dt = last === undefined ? 0 : Math.min(Math.max(time - last, 0), 0.1);
      last = time;
      for (const animal of herd) {
        animal.turnIn -= dt;
        if (animal.turnIn <= 0) {
          animal.heading += (random() - 0.5) * 1.6;
          animal.turnIn = 4 + random() * 7;
        }
        const step = animal.speed * dt;
        const nextX = animal.x + Math.sin(animal.heading) * 4;
        const nextZ = animal.z + Math.cos(animal.heading) * 4;
        if (!valid(nextX, nextZ) || Math.abs(height(nextX, nextZ) - height(animal.x, animal.z)) > 2.5) {
          animal.heading += Math.PI * (0.6 + random() * 0.8);
          animal.turnIn = 3;
        } else {
          animal.x += Math.sin(animal.heading) * step;
          animal.z += Math.cos(animal.heading) * step;
        }
        animal.stride += step * 2.2;
        const hop = animal.s.hop ? Math.abs(Math.sin(animal.stride * 1.4)) * 0.6 : 0;
        animal.object.position.set(animal.x, height(animal.x, animal.z) + hop, animal.z);
        animal.object.rotation.y = animal.heading;
        for (const { pivot, phase } of animal.legs) pivot.rotation.x = Math.sin(animal.stride + phase) * (animal.s.hop ? 0.2 : 0.55);
      }
      for (const b of flock) {
        b.angle += b.rate * dt;
        const x = b.cx + Math.cos(b.angle) * b.radius;
        const z = b.cz + Math.sin(b.angle) * b.radius;
        b.group.position.set(x, Math.max(height(x, z), config.waterLevel) + b.lift + Math.sin(time * 0.6 + b.angle) * 2, z);
        b.group.rotation.y = Math.atan2(-Math.sin(b.angle) * Math.sign(b.rate), Math.cos(b.angle) * Math.sign(b.rate));
        for (const { pivot, side } of b.wings) pivot.rotation.z = side * Math.sin(time * b.flap) * 0.7;
      }
    },
  };
}
