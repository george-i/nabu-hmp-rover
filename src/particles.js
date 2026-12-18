import * as THREE from 'three/webgpu';
import { seededRandom } from './earth-visuals.js';

const BOX = 90;
const HEIGHT = 46;

// Small drifting motes that follow the rover and wrap around it, tuned per planet via `config.particles`.
export function createAmbientParticles(scene, config, track, sunlight) {
  const settings = config.particles;
  if (!settings) return null;
  const { count, color, size, opacity, drift, sway = 0.5, twinkle = 0 } = settings;
  const random = seededRandom(config.seed + 57);
  const mesh = track(new THREE.InstancedMesh(track(new THREE.OctahedronGeometry(1, 0)),
    track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })), count));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const tint = new THREE.Color(color).multiplyScalar(Math.max(0.35, sunlight.ambientLight));
  mesh.material.color.copy(tint);
  const motes = Array.from({ length: count }, () => ({
    x: random() * BOX, y: random() * HEIGHT, z: random() * BOX,
    scale: size * (0.5 + random() * 1.1), phase: random() * Math.PI * 2, speed: 0.6 + random() * 0.8,
  }));
  const transform = new THREE.Object3D();
  const wrap = (value, around, length) => ((value - around) % length + length) % length - length / 2 + around;
  scene.add(mesh);

  return {
    update(time, x, y, z) {
      for (let i = 0; i < count; i++) {
        const mote = motes[i];
        const wobble = Math.sin(time * mote.speed + mote.phase) * sway;
        transform.position.set(
          wrap(mote.x + drift[0] * time * mote.speed + wobble, x, BOX),
          wrap(mote.y + drift[1] * time * mote.speed + Math.cos(time * 0.7 + mote.phase) * sway * 0.5, y + 6, HEIGHT),
          wrap(mote.z + drift[2] * time * mote.speed - wobble, z, BOX));
        transform.scale.setScalar(mote.scale * (1 - twinkle + twinkle * (0.5 + 0.5 * Math.sin(time * 3 * mote.speed + mote.phase))));
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
