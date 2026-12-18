import * as THREE from 'three/webgpu';
import { seededRandom } from './earth-visuals.js';

const SKY_RADIUS = 1.42;

function skyPoint(azimuthDeg, elevationDeg, radius) {
  const azimuth = THREE.MathUtils.degToRad(azimuthDeg);
  const elevation = THREE.MathUtils.degToRad(elevationDeg);
  const flat = Math.cos(elevation);
  return new THREE.Vector3(Math.sin(azimuth) * flat, Math.sin(elevation), Math.cos(azimuth) * flat).multiplyScalar(radius);
}

function addStars(scene, config, track, { count, visibility, milkyWay }) {
  const random = seededRandom(config.seed + 31);
  const radius = config.size * SKY_RADIUS;
  const bandNormal = new THREE.Vector3(0.35, 0.8, 0.5).normalize();
  const bandU = new THREE.Vector3().crossVectors(bandNormal, new THREE.Vector3(0, 0, 1)).normalize();
  const bandV = new THREE.Vector3().crossVectors(bandNormal, bandU);
  const bandCount = milkyWay ? Math.round(count * 1.6) : 0;
  const stars = track(new THREE.InstancedMesh(track(new THREE.IcosahedronGeometry(1, 0)),
    track(new THREE.MeshBasicMaterial({ fog: false, depthWrite: false })), count + bandCount));
  const transform = new THREE.Object3D();
  const tints = ['#ffffff', '#cfe0ff', '#fff1cf', '#ffd6bd'].map(color => new THREE.Color(color));
  const color = new THREE.Color();

  for (let i = 0; i < count + bandCount; i++) {
    const inBand = i >= count;
    let position;
    if (inBand) {
      const angle = random() * Math.PI * 2;
      const spread = (random() + random() + random() - 1.5) * 0.17;
      position = bandU.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bandV, Math.sin(angle))
        .addScaledVector(bandNormal, spread).normalize();
    } else {
      position = new THREE.Vector3(random() - 0.5, random(), random() - 0.5).normalize();
    }
    if (position.y < 0.04) position.y = 0.04 + random() * 0.2;
    const magnitude = random() ** 3;
    transform.position.copy(position.normalize().multiplyScalar(radius));
    transform.scale.setScalar(config.size * (inBand ? 0.0009 : 0.0014) * (1 + 2.2 * magnitude));
    transform.updateMatrix();
    stars.setMatrixAt(i, transform.matrix);
    color.copy(tints[Math.floor(random() * tints.length)]).multiplyScalar(visibility * (inBand ? 0.45 : 0.55 + 0.45 * magnitude));
    stars.setColorAt(i, color);
  }
  stars.renderOrder = -2;
  scene.add(stars);
}

function addBody(scene, config, track, body, phaseSeed) {
  const radius = config.size * SKY_RADIUS * 0.96;
  const angular = THREE.MathUtils.degToRad(body.diameterDeg / 2);
  const geometry = track(new THREE.SphereGeometry(radius * Math.tan(angular), 24, 16));
  const normals = geometry.getAttribute('normal');
  const lightDirection = new THREE.Vector3(Math.cos(phaseSeed), 0.2, Math.sin(phaseSeed)).normalize();
  const base = new THREE.Color(body.color);
  const colors = new Float32Array(normals.count * 3);
  const shade = new THREE.Vector3();
  for (let i = 0; i < normals.count; i++) {
    shade.fromBufferAttribute(normals, i);
    base.clone().multiplyScalar(0.07 + 0.93 * THREE.MathUtils.smoothstep(shade.dot(lightDirection), -0.08, 0.35))
      .toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, track(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  mesh.position.copy(skyPoint(body.azimuth, body.elevation, radius));
  mesh.renderOrder = -1;
  scene.add(mesh);
}

// Night sky (shown only when the sun is below the horizon): stars, a Milky Way band and the planet's moons.
// `config.nightSky` is data-driven so each planet keeps its own sky.
export function addNightSky(scene, config, track, sunlight) {
  const sky = config.nightSky;
  if (!sky || sunlight.directLight) return;
  addStars(scene, config, track, sky.stars);
  sky.bodies?.forEach((body, index) => addBody(scene, config, track, body, 1.1 + index * 1.7));
}
