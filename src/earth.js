import * as THREE from 'three/webgpu';
import { createRoverRun } from './rover-run.js';
import { addDaylight, plantForest, seededRandom, surfaceTexture } from './earth-visuals.js';
import { addNightSky } from './night-sky.js';
import { createAmbientParticles } from './particles.js';
import { createWeather } from './weather.js';
import { buildPlanetWorld } from './planet-world.js';
import { buildHeavyRover } from './heavy-rover.js';
import { coinReached, coinSlots, createCoins } from './coins.js';
import { createRaceLines, raceLines } from './finish-lines.js';
import { addObstacles } from './obstacles.js';
import { createNpcFleet, createNpcView } from './npc-rovers.js';
import { orbitRover } from './rover-camera.js';
import { DEFAULT_SUN_POSITION, getSunPosition } from './solar-conditions.js';
import { createRunTraceReporter } from './simulation-trace.js';
import { applyEarthGeography, defaultGeography } from './earth-geography.js';
import { createAnimals } from './animals.js';

export function earthTerrain(config) {
  const g = { ...defaultGeography, ...config.geography };
  const scale = config.size / 180;
  const pad = { x: -27 * scale, z: 18 * scale, y: 3 };
  const phase = seededRandom(config.seed)() * Math.PI * 2;
  const smooth = THREE.MathUtils.smoothstep;
  const riverDip = (x, z, r) => r.depth * Math.exp(-(((x - r.x - r.wiggle * Math.sin(z * 0.04 + (r.phase ?? 0))) / r.width) ** 2));
  const height = (worldX, worldZ) => {
    const x = worldX / scale;
    const z = worldZ / scale;
    const lake = Math.hypot((x - g.lake.x) / g.lake.rx, (z - g.lake.z) / g.lake.rz);
    const ridge = g.ridge.amp * Math.exp(-(((z - g.ridge.z) / g.ridge.width) ** 2) + 0.35 * Math.cos(x * 0.12));
    const hills = g.hills * Math.sin(x * 0.09 + phase) * Math.cos(z * 0.13) + g.hills / 3 * 1.1 * Math.sin((x + z) * 0.29);
    const dunes = g.dunes * (Math.sin(x * 0.21 + z * 0.05 + phase) + 0.5 * Math.sin(z * 0.17 - x * 0.08));
    let ground = g.base + ridge + hills + dunes - g.lake.depth * Math.exp(-1.2 * lake ** 2);
    if (g.river) ground -= riverDip(x, z, g.river);
    for (const river of g.rivers ?? []) ground -= riverDip(x, z, river);
    for (const { x: lx, z: lz, rx, rz, depth } of g.lakes ?? []) ground -= depth * Math.exp(-1.2 * Math.hypot((x - lx) / rx, (z - lz) / rz) ** 2);
    for (const { x: px, z: pz, amp, radius } of g.peaks ?? []) ground += amp * Math.exp(-(((x - px) ** 2 + (z - pz) ** 2) / (2 * radius ** 2)));
    if (g.coast) ground -= g.coast.depth * smooth(x, g.coast.x, g.coast.x + 30);
    if (g.walls) ground += g.walls.amp * smooth(Math.abs(x), g.walls.start, g.walls.start + 38);
    const distance = Math.hypot(worldX - pad.x, worldZ - pad.z) / scale;
    return THREE.MathUtils.lerp(pad.y, ground, smooth(distance, 1, 4));
  };
  return { height, pad };
}

function buildValley(scene, config, track, { height, pad }) {
  const { size, waterLevel, seed } = config;
  const random = seededRandom(seed);
  const phase = random() * Math.PI * 2;
  const half = size / 2;

  const terrain = track(new THREE.PlaneGeometry(size, size, 240, 240));
  terrain.rotateX(-Math.PI / 2);
  const points = terrain.getAttribute('position');
  const colors = new Float32Array(points.count * 3);
  const grass = new THREE.Color(config.grass);
  const shore = new THREE.Color(config.shore);
  const rock = new THREE.Color(config.rock);
  const tint = new THREE.Color();
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    const z = points.getZ(i);
    const y = height(x, z);
    points.setY(i, y);
    const laneX = pad.x + 3 * Math.sin((z - pad.z) / 78);
    const trail = z >= pad.z - 20 ? 1 - THREE.MathUtils.smoothstep(Math.abs(x - laneX), 7, 15) : 0;
    const beach = 1 - THREE.MathUtils.smoothstep(y, waterLevel + 0.1, waterLevel + 2.8);
    const variation = 0.86 + 0.12 * Math.sin(x / 39 + phase) * Math.cos(z / 41) + random() * 0.16;
    tint.copy(grass).lerp(shore, Math.max(trail, beach))
      .lerp(rock, THREE.MathUtils.smoothstep(y, 10, 23))
      .multiplyScalar(variation)
      .toArray(colors, i * 3);
  }
  terrain.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const groundDetail = track(surfaceTexture(seed, size / 28));
  scene.add(new THREE.Mesh(terrain, track(new THREE.MeshStandardMaterial({
    vertexColors: true, map: groundDetail, bumpMap: groundDetail, bumpScale: 0.27, roughness: 0.98,
  }))));

  const water = new THREE.Mesh(track(new THREE.PlaneGeometry(size, size)),
    track(new THREE.MeshStandardMaterial({ color: config.water, roughness: 0.26,
      bumpMap: track(surfaceTexture(seed + 1, size / 52)), bumpScale: 0.19 })));
  water.rotation.x = -Math.PI / 2;
  water.position.y = waterLevel;
  scene.add(water);

  scene.fog = new THREE.Fog(config.sky, half * 0.105, half * 0.55);
  return plantForest(scene, config, { height, pad }, track);
}

const COUNTDOWN_SECONDS = 3;

export async function mountPlanet(host, baseConfig, { signal, reportError, build, onUpdate, onRunEnded, sunPosition = DEFAULT_SUN_POSITION, planetName, location, plate, onCoin, onCollision, onCountdown }) {
  const config = baseConfig.type === 'earth-valley' ? applyEarthGeography(baseConfig, location?.id) : baseConfig;
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  const resources = new Set();
  const track = resource => {
    resources.add(resource);
    return resource;
  };
  const canvas = renderer.domElement;
  let observer, orbit;
  let frame;
  let closed = false;
  let failed = false;
  function dispose() {
    if (closed) return;
    closed = true;
    observer?.disconnect();
    orbit?.dispose();
    cancelAnimationFrame(frame);
    canvas.remove();
    for (const resource of [...resources].reverse()) resource.dispose();
    renderer.dispose().catch(error => console.warn('WebGPU cleanup failed', error));
  }

  try {
    await renderer.init();
    if (signal.aborted) { dispose(); return; }
    if (!renderer.backend.isWebGPUBackend) {
      dispose();
      reportError(new Error('No WebGPU adapter is available. Enable hardware acceleration or try another browser.'));
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(config.sky);
    const sunlight = getSunPosition(sunPosition);
    let world;
    if (config.type === 'earth-valley') {
      addDaylight(scene, config.size, track, sunlight);
      addNightSky(scene, config, track, sunlight);
      const terrain = earthTerrain(config);
      world = { ...terrain, obstacles: buildValley(scene, config, track, terrain) };
      scene.fog.color.multiplyScalar(sunlight.ambientLight);
    } else {
      world = buildPlanetWorld(scene, config, track, sunlight);
    }
    const planetId = (planetName ?? config.name ?? '').toLowerCase();
    world.obstacles = [...world.obstacles, ...addObstacles(scene, config, track, world, planetId)];
    const particles = createAmbientParticles(scene, config, track, sunlight);
    const weather = createWeather(scene, config, track, sunlight, world.height);
    const animals = config.type === 'earth-valley' ? createAnimals(scene, config, track, { height: world.height, pad: world.pad }) : null;
    createRaceLines(scene, raceLines({ config, pad: world.pad, groundHeight: world.height }), track);
    const coins = createCoins(scene, coinSlots({ config, pad: world.pad, groundHeight: world.height }), track);
    const run = createRoverRun({ config, groundHeight: world.height, pad: world.pad, build, obstacles: world.obstacles, sunPosition, location });
    const fleet = createNpcFleet({ config, pad: world.pad, groundHeight: world.height, obstacles: world.obstacles });
    const reportRunTrace = createRunTraceReporter(onRunEnded, { planetName, locationName: location?.name, fuelId: build?.fuel });

    const camera = new THREE.PerspectiveCamera(53, 1, 0.1, config.size * 2);
    const rover = buildHeavyRover(track, { plate, build });
    scene.add(rover.root);
    const npcView = createNpcView(scene, track, fleet, config);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Exterior view of the rover at ${config.name}. Drag to orbit, scroll to zoom.`);
    host.append(canvas);

    let view = run.snapshot();
    const draw = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      const { x, z, altitude, heading, travel, steerAngle, boosting, hovering, hoverHeight } = view;
      const groundBlend = config.flight ? 0 : 1 - THREE.MathUtils.clamp((altitude - world.height(x, z)) / 1.45, 0, 1);
      const sin = Math.sin(heading), cos = Math.cos(heading);
      const slope = (dx, dz) => Math.atan2(world.height(x + dx, z + dz) - world.height(x - dx, z - dz), 2 * Math.hypot(dx, dz));
      rover.root.position.set(x, altitude, z);
      rover.root.rotation.y = heading;
      rover.pose({ travel, steer: steerAngle, boost: boosting, hover: hovering || hoverHeight > 0.05 ? Math.max(0.2, hoverHeight * 0.65) : 0,
        time: performance.now(), pitch: -slope(1.5 * sin, 1.5 * cos) * groundBlend - (boosting ? 0.04 : 0),
        roll: slope(1.1 * cos, -1.1 * sin) * groundBlend });
      orbit.position(x, altitude + 1.35, z, heading, world.height);
      particles?.update(performance.now() / 1000, x, altitude, z);
      weather?.update(performance.now() / 1000, x, altitude, z);
      coins.update(performance.now() / 1000);
      npcView.update(performance.now() / 1000);
      animals?.update(performance.now() / 1000);
      renderer.render(scene, camera);
    };
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = host;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
    };
    const fail = error => {
      if (closed || failed) return;
      failed = true;
      run.interrupt();
      reportRunTrace(run.snapshot());
      reportError(error);
      dispose();
    };
    const guarded = fn => () => {
      if (closed) return;
      try { fn(); } catch (error) { fail(error); }
    };
    orbit = orbitRover(camera, canvas, guarded(draw), { yaw: -2.75, distance: 8.5 });
    renderer.onDeviceLost = () => fail(new Error('The WebGPU device was lost. Return to the planet list and reopen the test range.'));
    resize();
    observer = new ResizeObserver(guarded(resize));
    observer.observe(host);
    onUpdate(view);

    const tick = 1 / 60;
    let previous = view;
    let latest = view;
    let last = performance.now();
    let nextTelemetry = last;
    let accumulator = 0;
    let countdown = 0;
    let announced = null;
    let goClearAt = 0;
    const drawer = host.closest('dialog');
    const animate = () => {
      if (closed) return;
      try {
        const now = performance.now();
        if (!drawer.open || document.hidden) {
          last = now;
          accumulator = 0;
          frame = requestAnimationFrame(animate);
          return;
        }
        accumulator += Math.min((now - last) / 1000, 0.25);
        last = now;
        while (accumulator >= tick) {
          previous = latest;
          if (countdown > 0) {
            accumulator -= tick;
            if (latest.phase !== 'running') {
              countdown = 0;
              onCountdown?.(null);
              continue;
            }
            countdown = Math.max(0, countdown - tick);
            const shown = Math.ceil(countdown - 1e-9);
            if (shown !== announced) {
              announced = shown;
              onCountdown?.(shown);
              if (shown === 0) goClearAt = now + 900;
            }
            continue;
          }
          const wasRunning = latest.phase === 'running';
          run.update(tick);
          latest = run.snapshot();
          accumulator -= tick;
          if (wasRunning && latest.phase === 'failed' && String(latest.log).includes('Incident:')) onCollision?.({ kind: 'player', volume: 1 });
          if (latest.phase === 'running') {
            fleet.start();
            const events = fleet.update(tick, latest, coins.remaining());
            for (const event of events) {
              if (event.type === 'coin') coins.remove(event.slot.distance);
              else if (event.type === 'player-collision') {
                run.crash(`Collision with rover ${event.npc.plate}.`);
                onCollision?.({ kind: 'player', volume: 1 });
              } else if (event.type === 'crash') {
                const distance = Math.hypot(event.npc.x - latest.x, event.npc.z - latest.z);
                onCollision?.({ kind: 'npc', volume: Math.max(0.12, 1 - distance / 120) });
              }
            }
            if (events.some(event => event.type === 'player-collision')) latest = run.snapshot();
          }
          if (latest.phase === 'running') {
            for (const slot of coins.remaining()) {
              if (!coinReached(slot, latest, config.flight)) continue;
              coins.remove(slot.distance);
              onCoin?.(slot.distance);
            }
          }
        }
        const next = latest;
        if (goClearAt && now >= goClearAt) {
          goClearAt = 0;
          onCountdown?.(null);
        }
        const blend = accumulator / tick;
        const nextView = { boosting: next.boosting, hovering: next.hovering };
        for (const key of ['x', 'z', 'altitude', 'heading', 'travel', 'steerAngle', 'hoverHeight']) {
          nextView[key] = THREE.MathUtils.lerp(previous[key], next[key], blend);
        }
        if (particles || weather || npcView || coins.remaining().length || nextView.boosting || nextView.hovering || Object.keys(nextView).some(key => nextView[key] !== view[key])) {
          view = nextView;
          draw();
        }
        if (now >= nextTelemetry || next.log !== lastLog) {
          nextTelemetry = now + 100;
          if (next.distance !== lastSnapshot.distance || next.altitude !== lastSnapshot.altitude ||
              next.speed !== lastSnapshot.speed || next.elapsed !== lastSnapshot.elapsed || next.log !== lastLog) publish(next);
        }
        frame = requestAnimationFrame(animate);
      } catch (error) { fail(error); }
    };
    let lastSnapshot = view;
    let lastLog = view.log;
    function publish(next) {
      lastSnapshot = next;
      lastLog = next.log;
      reportRunTrace(next);
      onUpdate(next);
    }
    function syncControls() {
      latest = run.snapshot();
      publish(latest);
    }
    frame = requestAnimationFrame(animate);
    return {
      dispose,
      start() {
        if (closed || !run.start()) return false;
        countdown = COUNTDOWN_SECONDS;
        announced = COUNTDOWN_SECONDS;
        onCountdown?.(COUNTDOWN_SECONDS);
        syncControls();
        return true;
      },
      end() { run.end(); syncControls(); },
      setControls: controls => run.setControls(countdown > 0 ? undefined : controls),
      lift: direction => run.lift(direction),
      setTheme(id) { rover.setTheme(id); guarded(draw)(); },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

