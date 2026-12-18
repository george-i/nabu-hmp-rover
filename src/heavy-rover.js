import * as THREE from 'three/webgpu';

export const roverThemes = {
  industrial: { label: 'Industrial Blue', hull: [0.68, 0.65, 0.60], trim: [0.22, 0.20, 0.19], frame: [0.36, 0.34, 0.32], glow: [0.42, 0.78, 1], thruster: [0.35, 0.75, 1] },
  cyan: { label: 'Cyberpunk Cyan', hull: [0.24, 0.28, 0.34], trim: [0.10, 0.13, 0.18], frame: [0.18, 0.45, 0.56], glow: [0.05, 0.95, 1], thruster: [0.10, 0.90, 1] },
  magenta: { label: 'Plasma Magenta', hull: [0.28, 0.22, 0.30], trim: [0.14, 0.10, 0.16], frame: [0.48, 0.18, 0.38], glow: [1, 0.20, 0.72], thruster: [1, 0.25, 0.65] },
  gold: { label: 'Stealth Gold', hull: [0.18, 0.18, 0.20], trim: [0.10, 0.10, 0.11], frame: [0.76, 0.58, 0.22], glow: [1, 0.78, 0.25], thruster: [1, 0.65, 0.18] },
  pink: { label: 'Rose Pink', hull: [0.92, 0.60, 0.72], trim: [0.30, 0.14, 0.22], frame: [0.80, 0.36, 0.55], glow: [1, 0.55, 0.78], thruster: [1, 0.5, 0.75] },
};

const WHEEL_RADIUS = 0.56;
export const CHASSIS_HEIGHT = 0.48 + WHEEL_RADIUS * 1.045;

function hollowWheel() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 32; i++) {
    const radius = WHEEL_RADIUS * (i % 2 ? 0.985 : 1.045);
    const a = i / 32 * Math.PI * 2;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * radius, Math.sin(a) * radius);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.35, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const tire = new THREE.ExtrudeGeometry(shape, { depth: 0.44, bevelEnabled: false, curveSegments: 16 });
  tire.translate(0, 0, -0.22);
  tire.rotateY(Math.PI / 2);
  return tire;
}

export function licensePlateText(name) {
  return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 14).trim() : '';
}

function licensePlateTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = '#f4f1e6';
  context.fillRect(0, 0, 512, 160);
  context.strokeStyle = '#1b3a6b';
  context.lineWidth = 8;
  context.strokeRect(10, 10, 492, 140);
  context.fillStyle = '#1b3a6b';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = 'bold 22px monospace';
  context.fillText('ARES-IX', 256, 34);
  let size = 96;
  context.fillStyle = '#16181d';
  do context.font = `bold ${size}px monospace`; while (context.measureText(text).width > 450 && (size -= 4) > 20);
  context.fillText(text, 256, 94);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function buildHeavyRover(track, { plate, build } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = CHASSIS_HEIGHT;
  root.add(body);
  const plateText = licensePlateText(plate);
  if (plateText) {
    const texture = track(licensePlateTexture(plateText));
    const mount = new THREE.Mesh(track(new THREE.BoxGeometry(1.0, 0.34, 0.03)), track(new THREE.MeshStandardMaterial({ color: 0x25262a, metalness: 0.5, roughness: 0.5 })));
    mount.position.set(0, 0.42, -1.665);
    const face = new THREE.Mesh(track(new THREE.PlaneGeometry(0.94, 0.294)), track(new THREE.MeshBasicMaterial({ map: texture })));
    face.position.set(0, 0.42, -1.682);
    face.rotation.y = Math.PI;
    body.add(mount, face);
  }
  const box = track(new THREE.BoxGeometry());
  const tire = track(hollowWheel());
  const material = (color, metalness, roughness) => track(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const paint = {
    hull: material(0xffffff, 0.35, 0.42), trim: material(0xffffff, 0.55, 0.35), frame: material(0xffffff, 0.45, 0.38),
    glow: track(new THREE.MeshBasicMaterial({ toneMapped: false })),
    thruster: track(new THREE.MeshBasicMaterial({ toneMapped: false })),
  };
  const glass = material(0x192634, 0.45, 0.16);
  const solar = material(0x263e60, 0.45, 0.22);
  const rubber = material(0x403832, 0.2, 0.65);

  function part(mat, position, scale, rotation = [0, 0, 0], parent = body) {
    const mesh = new THREE.Mesh(box, mat);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.rotation.set(...rotation, 'ZYX');
    parent.add(mesh);
    return mesh;
  }

  const { hull, trim, frame, glow, thruster } = paint;
  part(trim, [0, -0.15, -0.05], [1.45, 0.34, 3.25]);
  part(frame, [0, -0.45, 1.38], [1.85, 0.22, 0.26]);
  part(trim, [0, -0.45, 1.38], [0.46, 0.36, 0.42]);
  part(hull, [0, 0.56, -0.58], [1.82, 0.98, 2.15]);
  part(hull, [0, 1.20, -0.58], [1.48, 0.30, 2.05]);
  part(frame, [0, 0.14, 1.48], [1.56, 0.34, 0.72], [0.18, 0, 0]);
  part(frame, [0, 0.58, 1.24], [1.62, 0.82, 0.92]);
  part(glass, [0, 0.58, 1.66], [1.46, 0.66, 0.14], [-0.18, 0, 0]);
  for (const x of [-0.74, 0, 0.74]) part(frame, [x, 0.58, 1.71], [0.10, 0.72, 0.10], [-0.18, 0, 0]);
  part(glass, [0, 1.04, 1.46], [1.34, 0.24, 0.12], [-0.68, 0, 0]);
  part(hull, [0, 1.18, 1.18], [1.42, 0.18, 0.62]);
  part(glow, [0, 1.24, 1.48], [0.92, 0.07, 0.09], [-0.25, 0, 0]);
  for (const x of [-0.64, -0.50, 0.50, 0.64]) part(glow, [x, 1.16, 1.58], [0.11, 0.11, 0.10]);

  const choice = { hull: 'polymer_hull', engine: 'brushless_motor', fuel: 'electric', sensor: 'optical_camera', motion: 'wheels', ...build };
  const cyl = (mat, position, rTop, rBottom, height, rotation = [0, 0, 0], parent = body) => {
    const mesh = new THREE.Mesh(track(new THREE.CylinderGeometry(rTop, rBottom, height, 20)), mat);
    mesh.position.set(...position);
    mesh.rotation.set(...rotation, 'ZYX');
    parent.add(mesh);
    return mesh;
  };
  const ALONG_Z = [Math.PI / 2, 0, 0];
  const reactor = track(new THREE.MeshBasicMaterial({ color: 0x66ff8a, toneMapped: false }));
  const fuelCan = material(0xb23a2a, 0.3, 0.55);
  const steel = material(0x8c9097, 0.85, 0.3);

  const finishes = { polymer_hull: [0.08, 0.62], aluminum_hull: [0.8, 0.38], titanium_hull: [0.92, 0.5], ceramic_hull: [0.05, 0.1] };
  const [hullMetal, hullRough] = finishes[choice.hull] ?? finishes.polymer_hull;
  hull.metalness = hullMetal;
  hull.roughness = hullRough;
  if (choice.hull === 'aluminum_hull') {
    for (const z of [-1.4, -1.0, -0.6, -0.2, 0.2]) part(trim, [0, 1.36, z], [1.46, 0.03, 0.05]);
    for (const side of [-1, 1]) for (const z of [-1.3, -0.58, 0.14]) part(steel, [side * 0.92, 0.9, z], [0.03, 0.05, 0.05]);
  } else if (choice.hull === 'titanium_hull') {
    for (const side of [-1, 1]) {
      part(frame, [side * 1.0, 0.56, -0.58], [0.07, 0.84, 1.95]);
      part(trim, [side * 1.0, 0.56, -0.58], [0.09, 0.08, 1.7]);
    }
    part(frame, [0, 1.37, -0.58], [1.1, 0.05, 1.7]);
    for (const z of [-1.35, -0.58, 0.2]) part(steel, [0, 1.41, z], [0.16, 0.04, 0.16]);
  } else if (choice.hull === 'ceramic_hull') {
    for (const side of [-1, 1]) for (const z of [-1.3, -0.9, -0.5, -0.1]) part(trim, [side * 0.92, 0.56, z], [0.02, 0.9, 0.025]);
    for (const x of [-0.45, 0, 0.45]) part(trim, [x, 1.36, -0.58], [0.025, 0.02, 1.9]);
  }

  const engineMount = [0, 1.5, -1.15];
  if (choice.engine === 'brushless_motor') {
    cyl(trim, engineMount, 0.26, 0.26, 0.55, ALONG_Z);
    cyl(glow, [0, 1.5, -0.86], 0.285, 0.285, 0.05, ALONG_Z);
  } else if (choice.engine === 'turbine') {
    cyl(steel, engineMount, 0.3, 0.26, 0.9, ALONG_Z);
    cyl(glass, [0, 1.5, -0.7], 0.27, 0.27, 0.04, ALONG_Z);
    cyl(thruster, [0, 1.5, -1.64], 0.22, 0.3, 0.08, ALONG_Z);
    cyl(trim, [0, 1.5, -1.4], 0.32, 0.32, 0.06, ALONG_Z);
  } else if (choice.engine === 'piston_engine') {
    part(trim, [0, 1.46, -1.15], [0.7, 0.2, 0.75]);
    for (const z of [-1.4, -1.15, -0.9]) {
      for (const x of [-0.18, 0.18]) cyl(steel, [x, 1.66, z], 0.07, 0.07, 0.2);
    }
    cyl(steel, [0.34, 1.62, -1.45], 0.045, 0.045, 0.55, [0, 0, Math.PI / 2]);
  } else if (choice.engine === 'sealed_drive') {
    part(frame, [0, 1.5, -1.15], [0.8, 0.34, 0.8]);
    for (const x of [-0.32, 0.32]) for (const z of [-1.45, -0.85]) cyl(steel, [x, 1.69, z], 0.04, 0.04, 0.04);
    part(glow, [0, 1.5, -0.74], [0.4, 0.04, 0.03]);
  }

  if (choice.fuel === 'electric') {
    part(trim, [0, -0.42, -0.05], [1.0, 0.16, 2.2]);
    part(glow, [0, -0.42, 1.06], [0.5, 0.04, 0.03]);
  } else if (choice.fuel === 'gas') {
    for (const side of [-1, 1]) {
      cyl(steel, [side * 0.5, -0.44, -0.05], 0.17, 0.17, 2.0, ALONG_Z);
      for (const z of [-1.05, 0.95]) cyl(frame, [side * 0.5, -0.44, z], 0.19, 0.19, 0.05, ALONG_Z);
    }
  } else if (choice.fuel === 'nuclear') {
    cyl(trim, [0, 0.98, -1.9], 0.2, 0.2, 0.7);
    for (const y of [0.7, 0.84, 0.98, 1.12, 1.26]) cyl(frame, [0, y, -1.9], 0.3, 0.3, 0.025);
    cyl(reactor, [0, 0.98, -1.9], 0.1, 0.1, 0.72);
  } else if (choice.fuel === 'gasoline') {
    part(fuelCan, [0, 0.95, -1.78], [0.78, 0.5, 0.2]);
    part(steel, [0.22, 1.24, -1.78], [0.14, 0.08, 0.14]);
    part(trim, [0, 0.95, -1.9], [0.5, 0.06, 0.04], [0, 0, 0.6]);
  }

  const sensorHead = new THREE.Group();
  sensorHead.position.set(0, 1.77, 0.85);
  body.add(sensorHead);
  cyl(trim, [0, 1.52, 0.85], 0.04, 0.05, 0.5);
  if (choice.sensor === 'optical_camera') {
    part(trim, [0, 0.04, 0], [0.34, 0.22, 0.28], [0, 0, 0], sensorHead);
    cyl(glass, [0, 0.04, 0.17], 0.08, 0.08, 0.06, ALONG_Z, sensorHead);
  } else if (choice.sensor === 'lidar') {
    cyl(trim, [0, 0.02, 0], 0.2, 0.22, 0.2, [0, 0, 0], sensorHead);
    cyl(glow, [0, 0.02, 0], 0.205, 0.205, 0.035, [0, 0, 0], sensorHead);
    cyl(steel, [0, 0.16, 0], 0.12, 0.2, 0.08, [0, 0, 0], sensorHead);
  } else if (choice.sensor === 'terrain_radar') {
    cyl(frame, [0, 0.12, 0.08], 0.4, 0.4, 0.04, [Math.PI / 2 - 0.35, 0, 0], sensorHead);
    cyl(steel, [0, 0.14, 0.3], 0.025, 0.025, 0.3, [Math.PI / 2 - 0.35, 0, 0], sensorHead);
    part(trim, [0, 0, 0], [0.22, 0.14, 0.22], [0, 0, 0], sensorHead);
  } else if (choice.sensor === 'hardened_radar') {
    part(frame, [0, 0.02, 0], [0.5, 0.2, 0.44], [0, 0, 0], sensorHead);
    cyl(trim, [0, 0.26, 0.04], 0.28, 0.28, 0.07, [Math.PI / 2 - 0.35, 0, 0], sensorHead);
    cyl(glow, [0, 0.28, 0.2], 0.05, 0.05, 0.12, [Math.PI / 2 - 0.35, 0, 0], sensorHead);
    for (const x of [-0.27, 0.27]) part(steel, [x, 0.02, 0], [0.04, 0.22, 0.4], [0, 0, 0], sensorHead);
  }

  if (choice.motion === 'thrusters' || choice.motion === 'stabilized_thrusters') {
    for (const side of [-1, 1]) {
      cyl(trim, [side * 1.08, 0.95, -1.15], 0.15, 0.15, 0.9, ALONG_Z);
      cyl(thruster, [side * 1.08, 0.95, -1.62], 0.11, 0.14, 0.06, ALONG_Z);
      part(frame, [side * 1.0, 0.95, -0.9], [0.14, 0.05, 0.3]);
      for (const z of [-1, 1]) cyl(trim, [side * 0.72, -0.28, z], 0.17, 0.2, 0.18);
    }
  }
  if (choice.motion === 'stabilized_thrusters') {
    for (const side of [-1, 1]) {
      part(frame, [side * 1.2, 1.1, -1.4], [0.04, 0.55, 0.7], [0, 0, side * 0.35]);
      part(glow, [side * 1.2, 0.78, -1.75], [0.05, 0.05, 0.05]);
    }
    cyl(glow, [0, 1.38, -0.2], 0.4, 0.4, 0.02);
  }

  const wheels = [];
  const boosters = [];
  const jets = [];
  for (const side of [-1, 1]) {
    part(frame, [side * 0.94, 0.48, -0.58], [0.10, 0.54, 2.08]);
    for (const z of [-0.18, -1.02]) part(glass, [side * 0.98, 0.64, z], [0.04, 0.14, 0.66]);
    part(frame, [side * 0.93, 0.52, 0.58], [0.08, 0.88, 0.50]);
    part(glass, [side * 0.96, 0.72, 0.58], [0.04, 0.34, 0.32]);
    part(glass, [side * 0.82, 0.58, 1.24], [0.06, 0.62, 0.64]);
    const rail = side * 0.58;
    part(frame, [rail, 1.38, -0.45], [0.06, 0.06, 2.15]);
    for (const z of [-1.35, -0.45, 0.45]) part(frame, [rail, 1.31, z], [0.05, 0.14, 0.05]);
    part(solar, [rail * 1.15, 1.24, -0.82], [0.46, 0.05, 0.92], [0, 0, -rail * 0.42]);
    part(glow, [side * 0.45, 0.14, 1.85], [0.24, 0.07, 0.07]);
    part(trim, [side * 0.52, 0.35, -1.75], [0.34, 0.32, 0.28]);
    boosters.push(part(thruster, [side * 0.52, 0.35, -2.25], [0.24, 0.22, 0.85]));
    for (const z of [-1, 1]) jets.push(part(glow, [side * 0.72, -0.35, z], [0.26, 1, 0.26]));

    for (const [z, steerFactor, width] of [[1.38, 1, 1.16], [0, 0, 1.18], [-1.32, -0.75, 1.16]]) {
      const x = side * width;
      part(frame, [x * 0.72, -0.32, z], [0.42, 0.14, 0.16]);
      const pivot = new THREE.Group();
      pivot.position.set(x, -0.48, z);
      const wheel = new THREE.Mesh(tire, rubber);
      pivot.add(wheel);
      body.add(pivot);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + 0.4;
        part(frame, [0, Math.sin(a) * 0.18, Math.cos(a) * 0.18], [0.23, 0.09, 0.36], [-a, 0, 0], wheel);
      }
      wheels.push({ pivot, wheel, steerFactor });
    }
  }

  function pose({ travel = 0, steer = 0, boost = false, hover = 0, time = 0, pitch = 0, roll = 0 } = {}) {
    body.rotation.set(pitch, 0, roll, 'ZYX');
    for (const { pivot, wheel, steerFactor } of wheels) {
      pivot.rotation.y = steerFactor * steer;
      wheel.rotation.x = travel / WHEEL_RADIUS;
    }
    const pulse = 1 + Math.sin(time * 0.025) * 0.14;
    if (choice.sensor === 'lidar') sensorHead.rotation.y = time * 0.006;
    else if (choice.sensor !== 'optical_camera') sensorHead.rotation.y = Math.sin(time * 0.002) * 0.9;
    for (const flame of boosters) {
      flame.visible = boost;
      flame.scale.z = 0.85 * pulse;
      flame.position.z = -1.89 - flame.scale.z / 2;
    }
    for (const jet of jets) {
      jet.visible = hover > 0;
      jet.scale.y = hover * pulse;
      jet.position.y = -0.35 - jet.scale.y / 2;
    }
  }

  function setTheme(id) {
    const theme = roverThemes[id];
    for (const [key, mat] of Object.entries(paint)) mat.color.setRGB(...theme[key]);
  }

  setTheme('industrial');
  pose();
  return { root, pose, setTheme };
}
