import * as THREE from 'three/webgpu';
import { seededRandom } from './earth-visuals.js';

const BOX = 70;
const HEIGHT = 40;
const UP = new THREE.Vector3(0, 1, 0);

const wrap = (value, around, length) => ((value - around) % length + length) % length - length / 2 + around;
const between = (random, [low, high]) => low + (high - low) * random();

function dimmed(color, sunlight) {
  return new THREE.Color(color).multiplyScalar(Math.max(0.3, sunlight.ambientLight));
}

// Rain, snow, sleet and wind-blown dust: streaks that fall along `velocity` and wrap around the rover.
function precipitation(scene, config, track, sunlight, spec, seed) {
  const random = seededRandom(seed);
  const mesh = track(new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 1, 1)),
    track(new THREE.MeshBasicMaterial({ color: dimmed(spec.color, sunlight), transparent: true, opacity: spec.opacity, depthWrite: false })), spec.count));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  const velocity = new THREE.Vector3(...spec.velocity);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, velocity.clone().normalize());
  const scale = new THREE.Vector3(spec.width, spec.length, spec.width);
  const drops = Array.from({ length: spec.count }, () => ({
    x: random() * BOX, y: random() * HEIGHT, z: random() * BOX, speed: 0.8 + random() * 0.4,
  }));
  const position = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  scene.add(mesh);
  return {
    update(time, x, y, z) {
      for (let i = 0; i < drops.length; i++) {
        const drop = drops[i];
        position.set(
          wrap(drop.x + velocity.x * time * drop.speed, x, BOX),
          wrap(drop.y + velocity.y * time * drop.speed, y + 6, HEIGHT),
          wrap(drop.z + velocity.z * time * drop.speed, z, BOX));
        mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// Distant cloud-to-cloud or cloud-to-ground strikes: a jagged bolt plus a brief, flickering scene flash.
function lightning(scene, config, track, sunlight, spec, seed) {
  const random = seededRandom(seed);
  const segments = 16;
  const geometry = track(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((segments + 1) * 3), 3));
  const material = track(new THREE.LineBasicMaterial({ color: spec.color, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  const bolt = new THREE.Line(geometry, material);
  bolt.frustumCulled = false;
  bolt.visible = false;
  const flash = new THREE.DirectionalLight(spec.color, 0);
  flash.position.set(0.3, 1, 0.2);
  scene.add(bolt, flash);

  const duration = 0.55;
  let next = null;
  let started = -1;
  const strike = (x, y, z) => {
    const azimuth = random() * Math.PI * 2;
    const distance = between(random, spec.range);
    const top = y + spec.bolt[0];
    const bottom = y + spec.bolt[1];
    const originX = x + Math.sin(azimuth) * distance;
    const originZ = z + Math.cos(azimuth) * distance;
    const points = geometry.getAttribute('position');
    let drift = 0;
    for (let i = 0; i <= segments; i++) {
      drift += (random() - 0.5) * distance * 0.04;
      points.setXYZ(i, originX + drift, THREE.MathUtils.lerp(top, bottom, i / segments), originZ + drift * 0.6);
    }
    points.needsUpdate = true;
    flash.position.set(Math.sin(azimuth), 0.8, Math.cos(azimuth));
  };

  return {
    update(time, x, y, z) {
      next ??= time + between(random, spec.interval) * 0.4;
      if (started < 0 && time >= next) {
        started = time;
        strike(x, y, z);
      }
      if (started >= 0) {
        const age = time - started;
        if (age > duration) {
          started = -1;
          next = time + between(random, spec.interval);
          bolt.visible = false;
          flash.intensity = 0;
        } else {
          const level = Math.exp(-age * 7) * (0.55 + 0.45 * Math.abs(Math.sin(age * 38)));
          bolt.visible = true;
          material.opacity = level;
          flash.intensity = spec.intensity * level;
        }
      }
    },
  };
}

// Dust devils: spinning columns that wander across the ground and widen with height.
function dustDevils(scene, config, track, sunlight, spec, seed, groundHeight) {
  const random = seededRandom(seed);
  const perColumn = 44;
  const range = BOX * 8;
  const mesh = track(new THREE.InstancedMesh(track(new THREE.OctahedronGeometry(1, 0)),
    track(new THREE.MeshBasicMaterial({ color: dimmed(spec.color, sunlight), transparent: true, opacity: 0.5, depthWrite: false })), spec.count * perColumn));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  const columns = Array.from({ length: spec.count }, () => ({
    x: random() * range, z: random() * range, phase: random() * Math.PI * 2, scale: 0.8 + random() * 0.5,
  }));
  const transform = new THREE.Object3D();
  scene.add(mesh);
  return {
    update(time, x, y, z) {
      let index = 0;
      for (const column of columns) {
        const centerX = wrap(column.x + spec.drift[0] * time + Math.sin(time * 0.17 + column.phase) * 12, x, range);
        const centerZ = wrap(column.z + spec.drift[2] * time + Math.cos(time * 0.13 + column.phase) * 12, z, range);
        const ground = groundHeight(centerX, centerZ);
        for (let j = 0; j < perColumn; j++) {
          const fraction = j / perColumn;
          const radius = spec.radius * column.scale * (0.25 + 1.5 * fraction);
          const angle = time * spec.spin * (1.3 - fraction * 0.6) + j * 0.9 + column.phase;
          transform.position.set(centerX + Math.cos(angle) * radius, ground + fraction * spec.height * column.scale, centerZ + Math.sin(angle) * radius);
          transform.scale.setScalar(0.35 + 0.9 * fraction);
          transform.updateMatrix();
          mesh.setMatrixAt(index++, transform.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// Shooting stars and, in vacuum, micrometeoroid streaks across the sky dome.
function meteors(scene, config, track, sunlight, spec, seed) {
  const random = seededRandom(seed);
  const radius = config.size * 1.3;
  const length = config.size * 0.05;
  const mesh = track(new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 1, 1)),
    track(new THREE.MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), spec.count));
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  const visibility = 1 - sunlight.directLight * 0.85;
  const streaks = Array.from({ length: spec.count }, () => ({ next: random() * spec.interval[1], start: -1, from: new THREE.Vector3(), to: new THREE.Vector3() }));
  const color = new THREE.Color(spec.color);
  const matrix = new THREE.Matrix4();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const quaternion = new THREE.Quaternion();
  const direction = new THREE.Vector3();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3(config.size * 0.0011, length, config.size * 0.0011);
  for (let i = 0; i < spec.count; i++) {
    mesh.setMatrixAt(i, hidden);
    mesh.setColorAt(i, color.clone().multiplyScalar(0));
  }
  scene.add(mesh);
  return {
    update(time) {
      streaks.forEach((streak, i) => {
        if (streak.start < 0 && time >= streak.next) {
          const azimuth = random() * Math.PI * 2;
          const elevation = THREE.MathUtils.degToRad(25 + random() * 45);
          streak.from.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(radius);
          streak.to.set(random() - 0.5, -0.25 - random() * 0.2, random() - 0.5).normalize().multiplyScalar(length * 5);
          streak.start = time;
        }
        if (streak.start < 0) return;
        const age = (time - streak.start) / 0.8;
        if (age >= 1) {
          streak.start = -1;
          streak.next = time + between(random, spec.interval);
          mesh.setMatrixAt(i, hidden);
          return;
        }
        direction.copy(streak.to).normalize();
        quaternion.setFromUnitVectors(UP, direction);
        position.copy(streak.from).addScaledVector(streak.to, age);
        mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
        mesh.setColorAt(i, color.clone().multiplyScalar(visibility * Math.sin(age * Math.PI)));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
  };
}

const builders = { precipitation, lightning, dustDevils, meteors };

export function createWeather(scene, config, track, sunlight, groundHeight) {
  const effects = (config.weather ?? []).map((spec, index) =>
    builders[spec.type]?.(scene, config, track, sunlight, spec, config.seed + 200 + index * 13, groundHeight)).filter(Boolean);
  if (!effects.length) return null;
  return { update(time, x, y, z) { for (const effect of effects) effect.update(time, x, y, z); } };
}
