import * as THREE from 'three/webgpu';

export const COIN_SPACING = 100;
const PICKUP_RADIUS = 3.5;
const GROUND_HEIGHT_TOLERANCE = 3;
const FLIGHT_HEIGHT_TOLERANCE = 14;

// One coin every 100 m along the run's starting heading (+z), up to the 1,000 m goal.
export function coinSlots({ config, pad, groundHeight, passDistance = 1000 }) {
  const edge = config.size / 2 - 2;
  const slots = [];
  for (let distance = COIN_SPACING; distance <= passDistance; distance += COIN_SPACING) {
    const x = pad.x, z = pad.z + distance;
    if (Math.abs(x) >= edge || Math.abs(z) >= edge) continue;
    const ground = groundHeight(x, z);
    slots.push({ distance, x, z, y: config.flight ? ground + config.flight.startAltitude : ground + 1.5 });
  }
  return slots;
}

export function coinReached(slot, { x, z, altitude }, flight) {
  return Math.hypot(slot.x - x, slot.z - z) <= PICKUP_RADIUS &&
    Math.abs(slot.y - altitude - (flight ? 0 : 1.5)) <= (flight ? FLIGHT_HEIGHT_TOLERANCE : GROUND_HEIGHT_TOLERANCE);
}

export function createCoins(scene, slots, track) {
  const faceGeometry = track(new THREE.CylinderGeometry(1.1, 1.1, 0.16, 28));
  const rimGeometry = track(new THREE.TorusGeometry(1.05, 0.1, 10, 28));
  const gold = track(new THREE.MeshStandardMaterial({ color: 0xffc933, emissive: 0x8a5a00, emissiveIntensity: 0.8, metalness: 0.9, roughness: 0.3 }));
  const bright = track(new THREE.MeshStandardMaterial({ color: 0xffe27a, emissive: 0xb07a10, emissiveIntensity: 0.9, metalness: 0.9, roughness: 0.25 }));
  const coins = slots.map(slot => {
    const group = new THREE.Group();
    const spin = new THREE.Group();
    const face = new THREE.Mesh(faceGeometry, gold);
    face.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(rimGeometry, bright);
    spin.add(face, rim);
    group.add(spin);
    group.position.set(slot.x, slot.y, slot.z);
    scene.add(group);
    return { slot, group, spin };
  });
  return {
    update(time) {
      for (const [index, { group, spin, slot }] of coins.entries()) {
        spin.rotation.y = time * 2.2 + index;
        group.position.y = slot.y + Math.sin(time * 2 + index) * 0.25;
      }
    },
    remove(distance) {
      const index = coins.findIndex(coin => coin.slot.distance === distance);
      if (index < 0) return;
      scene.remove(coins[index].group);
      coins.splice(index, 1);
    },
    remaining: () => coins.map(coin => coin.slot),
  };
}
