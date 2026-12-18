import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sunDirection } from './solar-conditions.js';

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function addDaylight(scene, size, track, sunlight) {
  scene.add(new THREE.HemisphereLight('#d8eaff', '#75644b', 1.65 * sunlight.ambientLight));
  if (!sunlight.directLight) {
    scene.background.set('#0a1328');
    return;
  }
  const sky = new SkyMesh();
  track(sky.geometry);
  track(sky.material);
  sky.scale.setScalar(size * 2.5);
  sky.turbidity.value = 2.6;
  sky.rayleigh.value = 1.65;
  sky.cloudCoverage.value = 0.38;
  sky.cloudDensity.value = 0.37;
  sky.cloudScale.value = 0.00055;
  const sun = new THREE.DirectionalLight('#fff0d9', 2.4 * sunlight.directLight);
  sun.position.set(...sunDirection(sunlight));
  sky.sunPosition.value.copy(sun.position).normalize();
  scene.add(sky, sun);
}

export function surfaceTexture(seed, repeats) {
  const random = seededRandom(seed);
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const grain = 193 + 16 * Math.sin(x * Math.PI / 16) * Math.sin(y * Math.PI / 8) + 48 * random();
    pixels[i] = pixels[i + 1] = pixels[i + 2] = grain;
    pixels[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeats, repeats);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function treeGeometry(type, seed, baseColor) {
  const random = seededRandom(seed);
  const parts = [];
  const bark = new THREE.Color(type ? '#6d5e49' : '#503e32');
  const foliage = new THREE.Color(baseColor).lerp(new THREE.Color(type ? '#57763c' : '#385842'), 0.6);
  const palette = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  function add(shape, color, variation) {
    const points = shape.getAttribute('position');
    const tints = new Float32Array(points.count * 3);
    for (let i = 0; i < points.count; i++) {
      palette.copy(color).multiplyScalar(0.7 + Math.min(points.getY(i) * 0.045, 0.3) + random() * variation)
        .toArray(tints, i * 3);
    }
    shape.setAttribute('color', new THREE.BufferAttribute(tints, 3));
    parts.push(shape);
  }

  function branch(from, to, startRadius, endRadius) {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const axis = end.clone().sub(start);
    const shape = new THREE.CylinderGeometry(endRadius, startRadius, axis.length(), 7);
    shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    shape.translate(...start.lerp(end, 0.5).toArray());
    add(shape, bark, 0.25);
  }

  function leaves(x, y, z, width, tall) {
    const shape = new THREE.SphereGeometry(1, 7, 5);
    const points = shape.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      const a = points.getX(i), b = points.getY(i), c = points.getZ(i);
      const ruffle = 1 + 0.19 * Math.sin(17 * a + 8 * b + 21 * c);
      points.setXYZ(i, a * ruffle, b * ruffle, c * ruffle);
    }
    shape.computeVertexNormals();
    shape.scale(width, tall, width * 0.8);
    shape.rotateY(random() * Math.PI * 2);
    shape.translate(x, y, z);
    add(shape, foliage.clone().multiplyScalar(0.82 + random() * 0.37), 0.28);
  }

  branch([0, 0, 0], [0.09, type ? 4.65 : 7.6, 0.08], 0.24, 0.07);
  const tiers = type ? 3 : 5;
  for (let tier = 0; tier < tiers; tier++) {
    const level = type ? 2.5 + tier * 0.9 : 2 + tier * 1.1;
    const spread = type ? 0.9 + tier * 0.16 : 1.75 - tier * 0.28;
    for (let arm = 0; arm < 4; arm++) {
      const angle = (arm + tier * 0.65) * Math.PI / 2 + 0.4 * random();
      const x = Math.cos(angle) * spread * (0.82 + random() * 0.28);
      const z = Math.sin(angle) * spread * (0.82 + random() * 0.28);
      const y = level + (type ? 0.9 : 0.15);
      branch([0.03, level, 0.02], [x, y, z], 0.09, 0.018);
      leaves(x, y + 0.26, z, type ? 0.86 : 0.62, type ? 0.94 : 0.5);
      if (!type) leaves(x * 0.49, y + 0.52, z * 0.49, 0.59, 0.54);
    }
  }
  leaves(0.05, type ? 5.35 : 7.35, 0.06, type ? 1.12 : 0.58, type ? 0.9 : 1.02);
  const merged = mergeGeometries(parts);
  for (const shape of parts) shape.dispose();
  merged.computeBoundingBox();
  return merged;
}

export function plantForest(scene, config, terrain, track) {
  const { height, pad } = terrain;
  const random = seededRandom(config.seed + 7);
  const material = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }));
  const meshes = [0, 1].map(type => {
    const mesh = track(new THREE.InstancedMesh(track(treeGeometry(type, config.seed + type, config.trees)), material, 340));
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  });
  const transform = new THREE.Object3D();
  const obstacles = [];

  function plant(x, z, type, scale) {
    const mesh = meshes[type];
    if (mesh.count === mesh.instanceMatrix.count) return;
    const y = height(x, z);
    if (y < config.waterLevel + 1 || y > 18 || Math.abs(x - pad.x) < 13) return;
    transform.position.set(x, y - 0.14, z);
    transform.rotation.y = random() * Math.PI * 2;
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    mesh.setMatrixAt(mesh.count++, transform.matrix);
    const { min, max } = mesh.geometry.boundingBox;
    const crownRadius = Math.max(-min.x, max.x, -min.z, max.z) * scale;
    obstacles.push({ x, z, bottom: y, top: y + (type ? 3 : 2) * scale, radius: 0.24 * scale },
      { x, z, bottom: y + (type ? 3 : 2) * scale, top: y + max.y * scale, radius: crownRadius });
  }

  plant(pad.x - 15, pad.z + 24, 0, 1.5);
  plant(pad.x + 17, pad.z + 30, 1, 1.55);
  plant(pad.x + 22, pad.z + 46, 0, 1.65);
  for (let i = 0; i < 980; i++) {
    const x = i < 375 ? pad.x + (random() - 0.5) * 260 : (random() - 0.5) * config.size;
    const z = i < 375 ? pad.z - 25 + random() * 1150 : (random() - 0.5) * config.size;
    const conifer = random() < (config.coniferShare ?? 0.66);
    const scale = 0.75 + random() * 1.5;
    if (random() < (config.density ?? 1)) plant(x, z, conifer ? 0 : 1, scale);
  }
  return obstacles;
}
