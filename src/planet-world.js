import * as THREE from 'three/webgpu';
import { seededRandom, surfaceTexture } from './earth-visuals.js';
import { addNightSky } from './night-sky.js';
import { DEFAULT_SUN_POSITION, getSunPosition, sunDirection } from './solar-conditions.js';

export function planetTerrain(config) {
  const pad = { x: 0, z: -config.size * 0.21 };
  if (config.type === 'clouds') return { pad, height: () => 0 };

  const random = seededRandom(config.seed);
  const phase = random() * Math.PI * 2;
  const craters = Array.from({ length: 10 }, (_, index) => ({
    x: (index % 2 ? -1 : 1) * (125 + random() * 940),
    z: (random() - 0.5) * config.size * 0.84,
    radius: 54 + random() * 135,
  }));
  const height = (x, z) => {
    const relief = Math.sin(x / 86 + phase) * Math.cos(z / 98) + 0.4 * Math.sin((x + z) / 39);
    let ground = 4 + 8 * relief;
    if (config.profile === 'craters') {
      for (const crater of craters) {
        const r = Math.hypot(x - crater.x, z - crater.z) / crater.radius;
        if (r > 1.65) continue;
        ground += 12 * Math.exp(-(((r - 1) / 0.19) ** 2)) - 32 * Math.exp(-((r / 0.78) ** 4));
      }
    } else if (config.profile === 'volcanic') {
      ground += 110 * Math.exp(-(((x + 310) / 157) ** 2) - (((z - 75) / 285) ** 2));
      ground += 43 * Math.exp(-(((x - 250) / 135) ** 2) - (((z + 220) / 460) ** 2));
      ground += 5 * Math.sin(x / 28 + Math.sin(z / 85));
    } else {
      ground += 12 * Math.sin(x / 41 + z / 115 + Math.sin(z / 135)) ** 2;
      ground += 52 * Math.exp(-(((x - 220) / 115) ** 2) - (((z - 110) / 430) ** 2));
    }
    return THREE.MathUtils.lerp(4, ground, THREE.MathUtils.smoothstep(Math.hypot(x - pad.x, z - pad.z), 12, 72));
  };
  return { pad, height };
}

function sky(scene, config, track, sunlight) {
  const geometry = track(new THREE.SphereGeometry(config.size * 1.55, 40, 24));
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const zenith = new THREE.Color(config.sky);
  const horizon = new THREE.Color(config.horizon);
  const tint = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    tint.copy(horizon).lerp(zenith, THREE.MathUtils.smoothstep(Math.abs(position.getY(i)) / config.size, 0, 0.9))
      .multiplyScalar(sunlight.ambientLight)
      .toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geometry, track(new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
  })));
  dome.renderOrder = -3;
  scene.add(dome);

  if (!config.atmosphere.pressureKpa && sunlight.directLight) {
    const random = seededRandom(config.seed + 11);
    const stars = new Float32Array(540 * 3);
    for (let i = 0; i < stars.length; i += 3) {
      const azimuth = random() * Math.PI * 2;
      const y = 0.05 + random() * 0.95;
      const radial = Math.sqrt(1 - y * y) * config.size * 1.42;
      stars[i] = Math.sin(azimuth) * radial;
      stars[i + 1] = y * config.size * 1.42;
      stars[i + 2] = Math.cos(azimuth) * radial;
    }
    const points = track(new THREE.BufferGeometry());
    points.setAttribute('position', new THREE.BufferAttribute(stars, 3));
    scene.add(new THREE.Points(points, track(new THREE.PointsMaterial({ color: '#b7bfcc', fog: false }))));
  }

  addNightSky(scene, config, track, sunlight);

  if (config.rings) {
    const rings = new THREE.Group();
    const bands = [[625, 675, '#c6a575'], [681, 747, '#e1c49b'], [758, 775, '#e7d2ab'], [787, 858, '#bda17e']];
    for (const [inner, outer, color] of bands) {
      rings.add(new THREE.Mesh(track(new THREE.RingGeometry(inner, outer, 96)),
        track(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false }))));
    }
    rings.position.set(-240, 680, 2240);
    rings.rotation.set(0.9, 0, -0.36);
    scene.add(rings);
  }

  if (sunlight.directLight) {
    const sun = new THREE.DirectionalLight(config.sun, (config.type === 'clouds' ? 1.65 : 2.45) * sunlight.directLight);
    sun.position.set(...sunDirection(sunlight));
    const disc = new THREE.Mesh(track(new THREE.SphereGeometry(config.size * 0.014, 16, 12)),
      track(new THREE.MeshBasicMaterial({ color: config.sun, fog: false })));
    disc.position.copy(sun.position).multiplyScalar(config.size * 1.35);
    scene.add(sun, disc);
  }
  scene.add(new THREE.HemisphereLight(config.horizon, config.rock, 1.35 * sunlight.ambientLight));
  if (config.fog) scene.fog = new THREE.Fog(horizon.multiplyScalar(sunlight.ambientLight), config.fog * 0.14, config.fog);
}

function cloudBands(config) {
  const phase = config.seed * 0.21;
  return (x, z) => {
    const swirl = config.profile === 'storm' ? 113 * Math.sin(x / 290 + phase) : 33 * Math.sin(x / 400 + phase);
    const band = Math.sin((z + swirl) / 63 + 1.4 * Math.sin(x / 178));
    const billow = Math.sin(x / 95 + z / 87) * Math.cos(z / 69 - x / 126);
    return { band, billow, altitude: 12 + band * 12 + billow * 5 };
  };
}

export function buildPlanetWorld(scene, config, track, sunlight = getSunPosition(DEFAULT_SUN_POSITION)) {
  const terrain = planetTerrain(config);
  const isFlight = config.type === 'clouds';
  sky(scene, config, track, sunlight);
  const extent = isFlight ? config.size * 2.4 : config.size;
  const ground = track(new THREE.PlaneGeometry(extent, extent, isFlight ? 200 : 240, isFlight ? 200 : 240));
  ground.rotateX(-Math.PI / 2);
  const points = ground.getAttribute('position');
  const colors = new Float32Array(points.count * 3);
  const base = new THREE.Color(config.ground);
  const bright = new THREE.Color(config.accent);
  const dark = new THREE.Color(config.rock);
  const tint = new THREE.Color();
  const clouds = cloudBands(config);
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    const z = points.getZ(i);
    if (isFlight) {
      const { band, billow, altitude } = clouds(x, z);
      points.setY(i, altitude);
      tint.copy(base).lerp(bright, THREE.MathUtils.smoothstep(band + 0.38 * billow, -0.08, 1.16))
        .lerp(dark, Math.max(0, -band) * (config.profile === 'haze' ? 0.15 : 0.45));
    } else {
      const h = terrain.height(x, z);
      points.setY(i, h);
      const streak = 0.5 + 0.5 * Math.sin(x / 47 + Math.sin(z / 88) + h / 18);
      tint.copy(base).lerp(bright, 0.35 * streak + 0.3 * (1 - THREE.MathUtils.smoothstep(Math.abs(x), 6, 20)))
        .lerp(dark, THREE.MathUtils.smoothstep(h, 15, 85) * 0.60);
    }
    tint.toArray(colors, i * 3);
  }
  ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const detail = track(surfaceTexture(config.seed, extent / (isFlight ? 118 : 22)));
  scene.add(new THREE.Mesh(ground, track(new THREE.MeshStandardMaterial({
    vertexColors: true, map: detail, bumpMap: detail, bumpScale: isFlight ? 0.15 : 0.42, roughness: 1,
  }))));

  const obstacles = [];
  if (!isFlight) {
    const random = seededRandom(config.seed + 90);
    const rocks = track(new THREE.InstancedMesh(track(new THREE.DodecahedronGeometry(1)),
      track(new THREE.MeshStandardMaterial({ color: config.rock, flatShading: true })), 260));
    const transform = new THREE.Object3D();
    rocks.count = 0;
    for (let i = 0; i < 260; i++) {
      const x = i === 0 ? -15 : i === 1 ? 18 : (random() - 0.5) * (i < 145 ? 390 : config.size - 40);
      const z = i < 2 ? terrain.pad.z + 33 + i * 12 : (random() - 0.5) * (config.size - 40);
      if (Math.abs(x) < 12) continue;
      const y = terrain.height(x, z);
      const width = i < 2 ? 3.8 : 0.7 + random() * 3.9;
      const height = width * (0.50 + random() * 0.53);
      transform.position.set(x, y + height * 0.25, z);
      transform.scale.set(width, height, width * 0.8);
      transform.rotation.y = random() * Math.PI * 2;
      transform.updateMatrix();
      rocks.setMatrixAt(rocks.count++, transform.matrix);
      obstacles.push({ kind: 'rock', x, z, bottom: y, top: y + height * 1.25, radius: width });
    }
    scene.add(rocks);
  }

  return { ...terrain, obstacles };
}
